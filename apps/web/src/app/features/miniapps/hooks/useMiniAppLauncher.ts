import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { SubWebViewMenuAction } from '@chatic/bridge-messages';
import { miniAppSaveProblemOf, type DomainMiniApp } from '@chatic/runtime-react';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { DOU_MINI_APPS } from '../../../bridge/inAppPages';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import type { MiniAppBadge } from '../components/MiniAppGridTile';
import type { CloudMiniApps } from './useCloudMiniApps';
import { useMiniAppOpener, type MiniAppOpenOutcome } from './useMiniAppOpener';

export interface MiniAppTileEntry {
    id: string;
    name: string;
    badge?: MiniAppBadge;
    status?: DomainMiniApp['status'];
    disabled?: boolean;
    onPress: () => void;
}

export const useMiniAppLauncher = (miniApps: CloudMiniApps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigateWithTransition();
    const { cloudId, cloudName, isOwner, active, newestFirst, isMine } = miniApps;
    const [editingId, setEditingId] = useState<string | null>(null);

    const removeFromMenu = async (app: DomainMiniApp) => {
        if (cloudId === null) return;
        try {
            await miniApps.removeMiniApp(cloudId, app.id);
            toast({ title: t('miniApps.sheet.removed') });
        } catch (failure) {
            const refused = miniAppSaveProblemOf(failure) === 'notAllowed';
            toast({
                title: t(refused ? 'miniApps.error.notAllowed' : 'miniApps.sheet.removeFailed'),
                variant: 'destructive',
            });
        }
    };

    const opener = useMiniAppOpener({
        cloudId,
        cloudName,
        isOwner,
        active,
        onOpened: (outcome: MiniAppOpenOutcome) => {
            if (outcome === 'failed') toast({ title: t('miniApps.openFailed'), variant: 'destructive' });
            if (outcome === 'outside') toast({ title: t('miniApps.openedOutside') });
        },
        onAddRequested: () => navigate(ROUTES.miniApps.register),
        onMenuAction: (id: string, action: SubWebViewMenuAction) => {
            const app = miniApps.mine.find(candidate => candidate.id === id);
            if (!app) return;
            if (action === 'edit') setEditingId(id);
            if (action === 'delete') void removeFromMenu(app);
        },
    });

    const press = (app: DomainMiniApp) => {
        if (app.status === 'active') {
            opener.open(app, { name: app.name, ...(isMine(app) ? { mine: true } : {}) });
        } else if (isMine(app)) navigate(ROUTES.miniApps.manage);
    };

    const douTiles = DOU_MINI_APPS.map(
        (page): MiniAppTileEntry => ({
            id: page.appId,
            name: t(page.titleKey),
            badge: 'dou',
            onPress: () => void opener.openDouMiniApp(page.appId),
        })
    );
    const cloudTiles =
        cloudId === null || miniApps.isLoading || miniApps.isError
            ? []
            : newestFirst.map(
                  (app): MiniAppTileEntry => ({
                      id: app.id,
                      name: app.name,
                      badge: isMine(app) ? 'mine' : undefined,
                      status: app.status,
                      disabled: app.status !== 'active' && !isMine(app),
                      onPress: () => press(app),
                  })
              );

    return {
        tiles: [...douTiles, ...cloudTiles],
        editing: miniApps.mine.find(app => app.id === editingId) ?? null,
        closeEditing: () => setEditingId(null),
        pendingConsent: opener.pendingConsent,
        answerConsent: opener.answerConsent,
    };
};

export type MiniAppLauncher = ReturnType<typeof useMiniAppLauncher>;
