import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { cn } from '@chatic/design-system-primitives';
import { ToastAction } from '@chatic/design-system-primitives/components/ui/toast';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { AlertDialog } from '@chatic/design-system-patterns-mobile';

import { useScreenBack } from '../../../navigation/useScreenBack';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components/PageHeader';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { MiniAppArrangeGrid, MiniAppHiddenGrid } from '../components/MiniAppArrangeGrid';
import { MiniAppFavoritesSwitchCard } from '../components/MiniAppFavoritesSwitchCard';
import { MiniAppLoadFailed } from '../components/MiniAppGrid';
import { ENTER, PRESS } from '../components/motion';
import { useArrangementDraft } from '../hooks/useArrangementDraft';
import { useCloudMiniApps } from '../hooks/useCloudMiniApps';
import { useMiniAppLauncher } from '../hooks/useMiniAppLauncher';

const UNDO_MS = 5000;

export const MiniAppArrangePage = () => {
    const { t } = useTranslation();
    const { toast, dismiss } = useToast();
    const navigate = useNavigateWithTransition();
    const rewrite = useNavigate();
    const goBack = useScreenBack(ROUTES.miniApps.root);
    const miniApps = useCloudMiniApps();
    const launcher = useMiniAppLauncher(miniApps);
    const draft = useArrangementDraft(launcher.ids, launcher.arranging);
    const [leaving, setLeaving] = useState(false);
    const isReady = !miniApps.isLoading && !miniApps.isError;
    const hidden = launcher.tilesOf(draft.hidden);

    const leave = () => {
        dismiss();
        goBack();
    };

    const finish = () => {
        if (draft.isChanged) draft.save();
        leave();
    };

    const offerUndo = (title: string, undo: () => void) => {
        const label = t('miniApps.favorites.undo');
        toast({
            title,
            duration: UNDO_MS,
            action: (
                <ToastAction altText={label} onClick={undo}>
                    {label}
                </ToastAction>
            ),
        });
    };

    const detailsOf = (id: string) => {
        if (!miniApps.apps.some(app => app.id === id)) return undefined;
        return () => {
            rewrite(ROUTES.miniApps.arrange, { replace: true, state: draft.historyState });
            navigate(ROUTES.miniApps.detail(id));
        };
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader
                    title={t('miniApps.arrange.title')}
                    onBack={() => (isReady && draft.isChanged ? setLeaving(true) : leave())}
                    rightAction={
                        isReady && (
                            <button
                                type="button"
                                onClick={finish}
                                className={cn('min-h-10 px-1 text-callout font-semibold text-foreground', PRESS)}
                            >
                                {t('miniApps.arrange.done')}
                            </button>
                        )
                    }
                />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pb-6">
                {miniApps.isError && <MiniAppLoadFailed onRetry={miniApps.retry} />}
                {miniApps.isLoading && (
                    <p role="status" className="px-4 py-3 text-footnote text-muted-foreground">
                        {t('miniApps.state.loading')}
                    </p>
                )}
                {isReady && (
                    <>
                        <MiniAppFavoritesSwitchCard
                            tiles={launcher.favoriteTilesWithout(draft.hiddenIds)}
                            on={draft.favoritesOn}
                            onChange={draft.showFavorites}
                        />

                        <h2 className="px-4 pt-3 text-heading font-bold text-foreground">{t('miniApps.all')}</h2>
                        <p className="px-4 pb-3 pt-1 text-footnote text-muted-foreground">
                            {t('miniApps.arrange.hint')}
                        </p>
                        {draft.shown.length === 0 && (
                            <p
                                role="status"
                                className={cn('px-6 py-6 text-center text-callout text-muted-foreground', ENTER)}
                            >
                                {t('miniApps.arrange.allHidden')}
                            </p>
                        )}
                        <MiniAppArrangeGrid
                            tiles={launcher.tilesOf(draft.shown)}
                            label={t('miniApps.all')}
                            markLabel={name => t('miniApps.arrange.hide', { name })}
                            onMark={id => offerUndo(t('miniApps.arrange.movedToHidden'), draft.hide(id))}
                            onReorder={draft.reorder}
                            onPress={detailsOf}
                        />

                        {hidden.length > 0 && (
                            <section className={cn('mt-6 border-t-8 border-muted/60 pt-4', ENTER)}>
                                <h2 className="px-4 pb-3 text-heading font-bold text-foreground">
                                    {t('miniApps.arrange.hidden')}
                                </h2>
                                <MiniAppHiddenGrid
                                    tiles={hidden}
                                    label={t('miniApps.arrange.hidden')}
                                    markLabel={name => t('miniApps.arrange.unhide', { name })}
                                    onMark={id => offerUndo(t('miniApps.arrange.movedToAll'), draft.unhide(id))}
                                    onPress={detailsOf}
                                />
                            </section>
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
                onConfirm={leave}
            />
        </div>
    );
};
