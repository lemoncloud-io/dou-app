import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import type { SubWebViewMenuAction } from '@chatic/bridge-messages';
import { avatarOf, miniAppSaveProblemOf, type AvatarRef, type DomainMiniApp } from '@chatic/runtime-react';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { DOU_MINI_APPS } from '../../../bridge/inAppPages';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import type { MiniAppBadge } from '../components/MiniAppGridTile';
import { arrangeIds, splitHidden } from '../utils/arrangement';
import type { CloudMiniApps } from './useCloudMiniApps';
import { useMiniAppArrangement } from './useMiniAppArrangement';
import { useMiniAppFavorites } from './useMiniAppFavorites';
import { useMiniAppOpener, type MiniAppOpenOutcome } from './useMiniAppOpener';

export interface MiniAppTileEntry {
    id: string;
    name: string;
    badge?: MiniAppBadge;
    image?: AvatarRef;
    status?: DomainMiniApp['status'];
    disabled?: boolean;
    onPress: () => void;
}

export const useMiniAppLauncher = (miniApps: CloudMiniApps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigateWithTransition();
    const { pathname } = useLocation();
    const { cloudId, cloudName, isOwner, active, newestFirst, isMine } = miniApps;
    const arranging = useMiniAppArrangement(cloudId);
    const { arrangement } = arranging;
    const favorites = useMiniAppFavorites(cloudId, { onAdded: arranging.forgetFavoritePlace });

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
            if (action === 'detail') {
                const detail = ROUTES.miniApps.detail(id);
                if (pathname !== detail) navigate(detail);
                return;
            }
            const app = miniApps.mine.find(candidate => candidate.id === id);
            if (!app) return;
            if (action === 'edit') navigate(ROUTES.miniApps.edit(id));
            if (action === 'delete') void removeFromMenu(app);
        },
        onFavoriteChange: (id, favorite) => void favorites.toggle(id, favorite),
    });

    const canOpen = (app: DomainMiniApp) => app.status === 'active';

    const press = (app: DomainMiniApp) => {
        if (canOpen(app)) {
            opener.open(app, {
                name: app.name,
                ...(isMine(app) ? { mine: true } : {}),
                detail: true,
                ...(favorites.ids ? { favorite: favorites.ids.includes(app.id) } : {}),
            });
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
                      image: avatarOf({ cid: cloudId, uploadId: app.uploadId }),
                      status: app.status,
                      disabled: app.status !== 'active' && !isMine(app),
                      onPress: () => press(app),
                  })
              );

    const everyTile = [...douTiles, ...cloudTiles];
    const everyId = everyTile.map(tile => tile.id);
    const tilesOf = (ids: string[]) => ids.flatMap(id => everyTile.find(tile => tile.id === id) ?? []);
    const favoriteIds = arrangeIds(favorites.ids ?? [], arrangement.favoriteOrder);

    const favoriteTilesWithout = (hidden: string[]) =>
        tilesOf(favoriteIds.filter(id => !hidden.includes(id))).filter(tile => !tile.disabled);

    return {
        ids: everyId,
        tiles: tilesOf(arrangeIds(everyId, arrangement.order)),
        shownTiles: tilesOf(splitHidden(everyId, arrangement).shown),
        tilesOf,
        arranging,
        favorites,
        favoriteIds,
        favoriteTilesWithout,
        favoriteTiles: favoriteTilesWithout(arrangement.hidden),
        canOpen,
        press,
        pendingConsent: opener.pendingConsent,
        answerConsent: opener.answerConsent,
    };
};

export type MiniAppLauncher = ReturnType<typeof useMiniAppLauncher>;
