import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { runtime, RELAY_CLOUD_ID } from '@chatic/runtime-react';
import { logger } from '@chatic/logger';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { BottomSheet, GroupLabel } from '@chatic/design-system-patterns-mobile';
import { IconCheck, IconSpinner } from '@chatic/design-system-assets/icons';

import { useActiveCloudPlaces, useCloudName, useCloudSessionCatalog, useInvitedClouds } from '../../../hooks';
import { useJoinedCloudIds } from '../../../hooks/useJoinedCloudIds';
import { useLogoutCloudSession } from '../../../runtime/useLogoutCloudSession';
import { useSiteSwitch } from '../../../runtime/useSiteSwitch';
import { resolvePlaceDisplayName } from '../../../utils';

interface ShareScopeSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

interface ScopeRowProps {
    label: string;
    selected: boolean;
    busy: boolean;
    disabled: boolean;
    onSelect: () => void;
}

const ScopeRow = ({ label, selected, busy, disabled, onSelect }: ScopeRowProps) => (
    <button
        type="button"
        role="radio"
        aria-checked={selected}
        disabled={disabled}
        onClick={onSelect}
        className="flex h-14 w-full items-center gap-3 rounded-2xl px-4 text-left active:bg-muted disabled:opacity-60"
    >
        <span className="min-w-0 flex-1 truncate text-body font-medium text-foreground">{label}</span>
        {busy ? (
            <IconSpinner className="size-5 shrink-0 animate-spin text-muted-foreground" />
        ) : (
            selected && <IconCheck className="size-5 shrink-0 text-main-accent" strokeWidth={2.5} />
        )}
    </button>
);

export const ShareScopeSheet = ({ open, onOpenChange }: ShareScopeSheetProps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const { selectedCloudId, selectedSiteId } = runtime.session.useSessionSelection();
    const currentCloudId = selectedCloudId ?? RELAY_CLOUD_ID;
    const isHome = currentCloudId === RELAY_CLOUD_ID;

    const nameOf = useCloudName();
    const { clouds: catalogClouds } = useCloudSessionCatalog();
    const { invitedClouds } = useInvitedClouds();
    const joinedCloudIds = useJoinedCloudIds(catalogClouds, invitedClouds);
    const pairedCloudIds = runtime.session.usePairedCloudIds();
    const cloudIds = useMemo(
        () => [RELAY_CLOUD_ID, ...new Set([...joinedCloudIds, ...pairedCloudIds])],
        [joinedCloudIds, pairedCloudIds]
    );

    const { places } = useActiveCloudPlaces();
    const { switchCloud, isPending: isSwitchingCloud } = runtime.session.useSwitchCloudSession();
    const { logoutCloudSession, isLoggingOutCloudSession } = useLogoutCloudSession();
    const { switchSite, isSwitching: isSwitchingSite } = useSiteSwitch();
    const [pendingId, setPendingId] = useState<string | null>(null);
    const isBusy = isSwitchingCloud || isLoggingOutCloudSession || isSwitchingSite || pendingId !== null;

    const failed = (error: unknown) => {
        logger.warn('chat.share_scope_switch_failed', 'share: switching the cloud or place failed', { error });
        toast({ title: t('share.scope.switchFailed') });
    };

    const selectCloud = async (cloudId: string) => {
        if (isBusy || cloudId === currentCloudId) return;
        setPendingId(cloudId);
        try {
            if (cloudId === RELAY_CLOUD_ID) {
                await logoutCloudSession();
                onOpenChange(false);
            } else {
                await switchCloud(cloudId);
            }
        } catch (error) {
            failed(error);
        } finally {
            setPendingId(null);
        }
    };

    const selectPlace = async (placeId: string) => {
        if (isBusy) return;
        if (placeId === selectedSiteId) {
            onOpenChange(false);
            return;
        }
        setPendingId(placeId);
        try {
            await switchSite(placeId);
            onOpenChange(false);
        } catch (error) {
            failed(error);
        } finally {
            setPendingId(null);
        }
    };

    const cloudLabel = (cloudId: string) =>
        cloudId === RELAY_CLOUD_ID ? t('cloudSessionSheet.douHome') : nameOf(cloudId);

    return (
        <BottomSheet
            open={open}
            onOpenChange={onOpenChange}
            title={t('share.scope.title')}
            onClose={() => onOpenChange(false)}
            closeLabel={t('share.close')}
            className="h-[80vh]"
        >
            <div className="flex flex-col pb-4">
                <GroupLabel label={t('share.scope.clouds')} />
                <div role="radiogroup" aria-label={t('share.scope.clouds')} className="flex flex-col px-2">
                    {cloudIds.map(cloudId => (
                        <ScopeRow
                            key={cloudId}
                            label={cloudLabel(cloudId)}
                            selected={cloudId === currentCloudId}
                            busy={pendingId === cloudId}
                            disabled={isBusy}
                            onSelect={() => void selectCloud(cloudId)}
                        />
                    ))}
                </div>
                {!isHome && places.length > 0 && (
                    <>
                        <GroupLabel label={t('share.scope.places')} />
                        <div role="radiogroup" aria-label={t('share.scope.places')} className="flex flex-col px-2">
                            {places.map(place => (
                                <ScopeRow
                                    key={place.id}
                                    label={resolvePlaceDisplayName(place, { isDefaultCloud: false }, t)}
                                    selected={place.id === selectedSiteId}
                                    busy={pendingId === place.id}
                                    disabled={isBusy}
                                    onSelect={() => void selectPlace(place.id)}
                                />
                            ))}
                        </div>
                    </>
                )}
            </div>
        </BottomSheet>
    );
};
