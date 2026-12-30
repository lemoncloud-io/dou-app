import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type {
    OnSubWebViewClosedPayload as SubWebViewClosed,
    SubWebViewMenuAction,
    SubWebViewMiniApp,
} from '@chatic/bridge-messages';
import { logger } from '@chatic/logger';
import { RELAY_CLOUD_ID, runtime, type DomainMiniApp } from '@chatic/runtime-react';
import {
    buildMiniAppLaunchParams,
    type MiniAppLink,
    subWebViewTrustOf,
    type SubWebViewTrust,
} from '@chatic/mini-app-protocol';

import { DOU_MINI_APPS } from '../../../bridge/inAppPages';
import { openSubWebView, type SubWebViewOpening } from '../../../bridge/subWebView';
import { miniAppHubUrl, resolveSubWebViewAppUrl } from '../../../bridge/subWebViewApps';
import { useActiveCloudPlaces, useMyProfile } from '../../../hooks';
import { deviceStore } from '../../../storage';
import { isDevBuild } from '../../../utils/buildEnv';
import { realName } from '../utils/realName';

export const miniAppConsentKey = (accountId: string, host: string) => `dou.miniAppConsent.${accountId}.${host}`;

const hasConsent = (accountId: string | null | undefined, host: string): boolean =>
    !!accountId && deviceStore.get(miniAppConsentKey(accountId, host)) === '1';

const writeConsent = (accountId: string | null | undefined, host: string): void => {
    if (accountId) deviceStore.set(miniAppConsentKey(accountId, host), '1');
};

type HubRequest = { kind: 'linkSettings' } | { kind: 'open'; id: string } | null;

const hubRequestOf = (result: unknown): HubRequest => {
    if (!result || typeof result !== 'object') return null;
    const { action, id } = result as { action?: unknown; id?: unknown };
    if (action === 'openMiniAppLinkSettings') return { kind: 'linkSettings' };
    if (action === 'openMiniApp' && typeof id === 'string') return { kind: 'open', id };
    return null;
};

const douMiniAppUrl = (appId: string) => resolveSubWebViewAppUrl({ appId, query: '' }, isDevBuild() ? 'dev' : 'prod');

const douMiniAppLinks = async (t: (key: string) => string): Promise<MiniAppLink[]> => {
    const links = await Promise.all(
        DOU_MINI_APPS.map(async ({ appId, titleKey }) => ({
            id: appId,
            name: t(titleKey),
            url: await douMiniAppUrl(appId),
        }))
    );
    return links.filter((link): link is MiniAppLink => link.url !== null);
};

const ICON_WAIT_MS = 1000;
const ICON_ADDRESS_MAX = 2048;

const iconOf = async (cid: string, uploadId: string | undefined): Promise<string | undefined> => {
    if (!uploadId || !runtime.links.subWebView) return undefined;
    const address = await Promise.race([
        runtime.avatar.uploadedImageAddress({ kind: 'upload', cid, uploadId }),
        new Promise<null>(resolve => setTimeout(() => resolve(null), ICON_WAIT_MS)),
    ]);
    return address && address.length <= ICON_ADDRESS_MAX && /^https:\/\//i.test(address) ? address : undefined;
};

const hostOf = (url: string): string => new URL(url).host;

export type MiniAppOpenOutcome = 'opened' | 'outside' | 'failed';

export interface PendingConsent {
    name: string;
    url: string;
}

export interface Launch extends PendingConsent {
    id: string | null;
    miniApp?: SubWebViewMiniApp;
    uploadId?: string;
}

interface Options {
    cloudId: string | null;
    cloudName: string;
    isOwner: boolean;
    active: readonly DomainMiniApp[];
    onOpened?: (outcome: MiniAppOpenOutcome) => void;
    onAddRequested?: () => void;
    onMenuAction?: (id: string, action: SubWebViewMenuAction) => void;
    onFavoriteChange?: (id: string, favorite: boolean) => void;
}

export const useMiniAppOpener = ({
    cloudId,
    cloudName,
    isOwner,
    active,
    onOpened,
    onAddRequested,
    onMenuAction,
    onFavoriteChange,
}: Options) => {
    const { t } = useTranslation();
    const launchCloudId = cloudId ?? RELAY_CLOUD_ID;
    const launchCloudName = cloudId ? cloudName : t('cloudSessionSheet.douHome');
    const { selectedSiteId } = runtime.session.useSessionSelection();
    const { places } = useActiveCloudPlaces();
    const place = places.find(candidate => candidate.id === selectedSiteId);
    const uid = runtime.session.useUidInCloud(launchCloudId);
    const { userId: accountId } = runtime.session.useSessionIdentity();
    const placeNick = useMyProfile().profile?.nick;
    const profileName = realName(runtime.session.useRuntimeProfile().userName);

    const [pending, setPending] = useState<{ cloudId: string | null; consent: Launch | null }>({
        cloudId,
        consent: null,
    });
    if (pending.cloudId !== cloudId) setPending({ cloudId, consent: null });
    const pendingConsent = pending.cloudId === cloudId ? pending.consent : null;

    const opening = useRef(false);
    const openedHub = useRef<{ viewId: string; cloudId: string } | null>(null);
    const openedApp = useRef<{ viewId: string; cloudId: string; id: string } | null>(null);
    const onOpenedRef = useRef(onOpened);
    onOpenedRef.current = onOpened;
    const answerHub = useRef<(hubCloudId: string, request: HubRequest) => void>(() => undefined);

    const answerMenu = useRef<(appCloudId: string, id: string, closed: SubWebViewClosed) => void>(() => undefined);
    answerMenu.current = (appCloudId, id, { action, favorite }) => {
        if (appCloudId !== launchCloudId) return;
        if (typeof favorite === 'boolean') onFavoriteChange?.(id, favorite);
        if (action) onMenuAction?.(id, action);
    };

    useEffect(
        () =>
            runtime.links.subWebView?.onClosed(closed => {
                const opened = openedApp.current;
                if (closed && closed.viewId === opened?.viewId) {
                    openedApp.current = null;
                    answerMenu.current(opened.cloudId, opened.id, closed);
                }
                const hub = openedHub.current;
                if (!closed || closed.viewId !== hub?.viewId) return;
                openedHub.current = null;
                answerHub.current(hub.cloudId, hubRequestOf(closed.result));
            }),
        []
    );

    const launch = useCallback(
        async ({ id, url, miniApp, uploadId }: Launch, trust: SubWebViewTrust) => {
            if (opening.current) return;
            if (!uid) {
                onOpenedRef.current?.('failed');
                return;
            }
            opening.current = true;
            const forHub = trust === 'firstParty';
            const placeName = place?.name ?? '';
            try {
                const params = buildMiniAppLaunchParams(
                    {
                        cloud: { id: launchCloudId, name: launchCloudName },
                        place: place && (placeName.trim() || !forHub) ? { id: place.id, name: placeName } : null,
                        user: {
                            id: uid,
                            placeNick,
                            profileName: profileName ?? (forHub ? t('miniApps.hub.guest') : null),
                        },
                        isOwner,
                        miniApps: forHub
                            ? [
                                  ...(await douMiniAppLinks(t)),
                                  ...active.map(({ id, name, url: link }) => ({ id, name, url: link })),
                              ]
                            : [],
                    },
                    trust
                );
                const icon = miniApp ? await iconOf(launchCloudId, uploadId) : undefined;
                const opened: SubWebViewOpening = await openSubWebView({
                    url,
                    params,
                    ...(miniApp ? { miniApp: { ...miniApp, ...(icon ? { icon } : {}) } } : {}),
                });
                openedHub.current =
                    opened.via === 'subWebView' && forHub ? { viewId: opened.viewId, cloudId: launchCloudId } : null;
                openedApp.current =
                    opened.via === 'subWebView' && id && miniApp
                        ? { viewId: opened.viewId, cloudId: launchCloudId, id }
                        : null;
                onOpenedRef.current?.(opened.via === 'subWebView' ? 'opened' : 'outside');
            } catch (error) {
                logger.error('router.mini_app_open_failed', 'A mini app could not be opened', {
                    error,
                    data: { trust },
                });
                onOpenedRef.current?.('failed');
            } finally {
                opening.current = false;
            }
        },
        [launchCloudId, uid, launchCloudName, place, placeNick, profileName, isOwner, active, t]
    );

    const open = useCallback(
        (app: DomainMiniApp | null, miniApp?: SubWebViewMiniApp) => {
            const url = app?.url ?? miniAppHubUrl(isDevBuild() ? 'dev' : 'prod');
            const launching: Launch = {
                id: app?.id ?? null,
                name: app?.name ?? '',
                url,
                miniApp,
                uploadId: app?.uploadId,
            };
            const trust = subWebViewTrustOf(url);
            if (!trust) {
                onOpenedRef.current?.('failed');
                return;
            }
            if (trust === 'external' && app && !hasConsent(accountId, hostOf(url))) {
                setPending({ cloudId, consent: launching });
                return;
            }
            void launch(launching, trust);
        },
        [launch, accountId, cloudId]
    );

    const openDouMiniApp = useCallback(async (appId: string) => {
        try {
            const url = await douMiniAppUrl(appId);
            if (!url) throw new Error(`No page for ${appId}`);
            await openSubWebView({ url, appId });
        } catch (error) {
            logger.error('router.mini_app_open_failed', 'A mini app could not be opened', {
                error,
                data: { trust: 'reviewed' },
            });
            onOpenedRef.current?.('failed');
        }
    }, []);

    const onAddRequestedRef = useRef(onAddRequested);
    onAddRequestedRef.current = onAddRequested;
    useEffect(() => {
        answerHub.current = (hubCloudId, request) => {
            if (!request || hubCloudId !== launchCloudId) return;
            if (request.kind === 'linkSettings') {
                if (isOwner) onAddRequestedRef.current?.();
                return;
            }
            if (DOU_MINI_APPS.some(page => page.appId === request.id)) {
                void openDouMiniApp(request.id);
                return;
            }
            const app = active.find(candidate => candidate.id === request.id);
            if (app) open(app);
        };
    }, [launchCloudId, isOwner, active, open, openDouMiniApp]);

    const answerConsent = useCallback(
        (agreed: boolean) => {
            const consent = pendingConsent;
            setPending({ cloudId, consent: null });
            if (!agreed || !consent) return;
            writeConsent(accountId, hostOf(consent.url));
            void launch(consent, 'external');
        },
        [pendingConsent, launch, accountId, cloudId]
    );

    return {
        openHub: () => open(null),
        open,
        openDouMiniApp,
        pendingConsent,
        answerConsent,
    };
};
