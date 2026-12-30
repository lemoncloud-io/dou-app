import { useState } from 'react';
import { Minus } from 'lucide-react';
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
import { MiniAppGrid, MiniAppLoadFailed } from '../components/MiniAppGrid';
import { MiniAppGridTile } from '../components/MiniAppGridTile';
import { MiniAppLauncherDialogs } from '../components/MiniAppLauncherDialogs';
import { ENTER, POP, PRESS } from '../components/motion';
import { useCloudMiniApps } from '../hooks/useCloudMiniApps';
import { useMiniAppLauncher } from '../hooks/useMiniAppLauncher';

const UNDO_MS = 5000;

export const MiniAppFavoritesPage = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigateWithTransition();
    const miniApps = useCloudMiniApps();
    const launcher = useMiniAppLauncher(miniApps);
    const { favorites } = launcher;
    const [removed, setRemoved] = useState<string[] | null>(null);
    const [leaving, setLeaving] = useState(false);

    if (miniApps.cloudId === null) return <Navigate to={ROUTES.miniApps.root} replace />;

    const isEditing = removed !== null;
    const isLoading = miniApps.isLoading || favorites.isLoading;
    const isError = miniApps.isError || favorites.isError;
    const tiles = launcher.favoriteTiles.filter(tile => !removed?.includes(tile.id));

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
        setRemoved(null);
    };

    const back = () => {
        if (favorites.busy) return;
        if (!removed) navigate(-1);
        else if (removed.length > 0) setLeaving(true);
        else setRemoved(null);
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
                            <ul
                                className="grid grid-cols-3 gap-x-2 gap-y-3 px-3"
                                aria-label={t('miniApps.favorites.title')}
                            >
                                {tiles.map(({ id, ...tile }) => (
                                    <li key={id} className="relative min-w-0">
                                        <MiniAppGridTile tileId={id} {...tile} disabled />
                                        <button
                                            type="button"
                                            aria-label={t('miniApps.favorites.takeOut', { name: tile.name })}
                                            onClick={() => takeOut(id)}
                                            className="absolute left-[calc(50%-3.25rem)] top-0 flex size-10 items-center justify-center"
                                        >
                                            <span
                                                className={cn(
                                                    'flex size-5 items-center justify-center rounded-full bg-destructive text-destructive-foreground',
                                                    POP
                                                )}
                                            >
                                                <Minus aria-hidden="true" size={14} strokeWidth={3} />
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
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
                onConfirm={() => setRemoved(null)}
            />
            <MiniAppLauncherDialogs launcher={launcher} />
        </div>
    );
};
