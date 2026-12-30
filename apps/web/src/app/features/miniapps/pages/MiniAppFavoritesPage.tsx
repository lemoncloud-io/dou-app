import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import { cn } from '@chatic/design-system-primitives';
import { ToastAction } from '@chatic/design-system-primitives/components/ui/toast';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { AlertDialog } from '@chatic/design-system-patterns-mobile';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components/PageHeader';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { MiniAppArrangeGrid } from '../components/MiniAppArrangeGrid';
import { MiniAppGrid, MiniAppLoadFailed } from '../components/MiniAppGrid';
import { MiniAppLauncherDialogs } from '../components/MiniAppLauncherDialogs';
import { ENTER, PRESS } from '../components/motion';
import { useCloudMiniApps } from '../hooks/useCloudMiniApps';
import { useMiniAppLauncher } from '../hooks/useMiniAppLauncher';
import { arrangeIds, reorderShown } from '../utils/arrangement';

const UNDO_MS = 5000;

export const MiniAppFavoritesPage = () => {
    const { t } = useTranslation();
    const { toast, dismiss } = useToast();
    const navigate = useNavigateWithTransition();
    const miniApps = useCloudMiniApps();
    const launcher = useMiniAppLauncher(miniApps);
    const { favorites } = launcher;
    const [removed, setRemoved] = useState<string[] | null>(null);
    const [order, setOrder] = useState<string[]>();
    const [leaving, setLeaving] = useState(false);

    if (miniApps.cloudId === null) return <Navigate to={ROUTES.miniApps.root} replace />;

    const isEditing = removed !== null;
    const isLoading = miniApps.isLoading || favorites.isLoading;
    const isError = miniApps.isError || favorites.isError;
    const kept = launcher.favoriteTiles;
    const allIds = arrangeIds(launcher.favoriteIds, order);
    const tiles = allIds.flatMap(id => (removed?.includes(id) ? [] : (kept.find(tile => tile.id === id) ?? [])));
    const isMoved = allIds.some((id, index) => id !== launcher.favoriteIds[index]);

    const stopEditing = () => {
        dismiss();
        setRemoved(null);
        setOrder(undefined);
    };

    const takeOut = (id: string) => {
        setRemoved(current => current && [...current, id]);
        const undo = t('miniApps.favorites.undo');
        toast({
            title: t('miniApps.favorites.removed'),
            duration: UNDO_MS,
            action: (
                <ToastAction
                    altText={undo}
                    onClick={() => setRemoved(current => current && current.filter(other => other !== id))}
                >
                    {undo}
                </ToastAction>
            ),
        });
    };

    const finish = async () => {
        if (!removed || favorites.busy) return;
        if (removed.length > 0 && !(await favorites.remove(removed))) return;
        if (isMoved) launcher.arranging.save({ favoriteOrder: allIds.filter(id => !removed.includes(id)) });
        stopEditing();
    };

    const back = () => {
        if (favorites.busy) return;
        if (!removed) navigate(-1);
        else if (removed.length > 0 || isMoved) setLeaving(true);
        else stopEditing();
    };

    const retry = () => {
        if (miniApps.isError) miniApps.retry();
        if (favorites.isError) favorites.retry();
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader
                    title={t('miniApps.favorites.title')}
                    onBack={back}
                    rightAction={
                        (isEditing || tiles.length > 0) && (
                            <button
                                type="button"
                                disabled={favorites.busy}
                                onClick={() => (isEditing ? void finish() : setRemoved([]))}
                                className={cn('min-h-10 px-1 text-callout font-semibold text-foreground', PRESS)}
                            >
                                {t(isEditing ? 'miniApps.favorites.done' : 'miniApps.favorites.edit')}
                            </button>
                        )
                    }
                />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pb-6">
                {isError ? (
                    <MiniAppLoadFailed onRetry={retry} />
                ) : !isLoading && tiles.length === 0 ? (
                    <p role="status" className={cn('px-6 pt-16 text-center text-callout text-muted-foreground', ENTER)}>
                        {t('miniApps.favorites.empty')}
                    </p>
                ) : (
                    <>
                        {!isLoading && (
                            <div className="flex flex-col gap-1 px-4 pb-3 pt-3 text-footnote text-muted-foreground">
                                <p role="status">{t('miniApps.count', { count: tiles.length })}</p>
                                {isEditing && <p>{t('miniApps.favorites.editHint')}</p>}
                            </div>
                        )}
                        {isEditing ? (
                            <MiniAppArrangeGrid
                                tiles={tiles}
                                label={t('miniApps.favorites.title')}
                                markLabel={name => t('miniApps.favorites.takeOut', { name })}
                                onMark={takeOut}
                                onReorder={shown => setOrder(reorderShown(allIds, shown))}
                            />
                        ) : (
                            <MiniAppGrid tiles={tiles} label={t('miniApps.favorites.title')} isLoading={isLoading} />
                        )}
                    </>
                )}
                <SafeAreaBottomSpacer />
            </div>

            <AlertDialog
                open={leaving}
                onOpenChange={setLeaving}
                title={t('miniApps.edit.leave.title')}
                description={t('miniApps.favorites.leaveBody')}
                cancelLabel={t('miniApps.favorites.stay')}
                confirmLabel={t('miniApps.register.leave.leave')}
                onConfirm={stopEditing}
            />
            <MiniAppLauncherDialogs launcher={launcher} />
        </div>
    );
};
