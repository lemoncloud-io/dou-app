import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { SubWebViewMenuAction } from '@chatic/bridge-messages';
import { miniAppSaveProblemOf, type DomainMiniApp } from '@chatic/runtime-react';
import { cn } from '@chatic/design-system-primitives';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { Button } from '@chatic/design-system-components-mobile';
import { IconChevronRight } from '@chatic/design-system-assets/icons';

import { IN_APP_PAGES } from '../../../bridge/inAppPages';
import { openSubWebView } from '../../../bridge/subWebView';
import { resolveSubWebViewAppUrl } from '../../../bridge/subWebViewApps';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { BottomNavSpacer } from '../../../ui/components/BottomNavSpacer';
import { isDevBuild } from '../../../utils/buildEnv';
import { MiniAppConsentDialog } from '../components/MiniAppConsentDialog';
import { MiniAppEditSheet } from '../components/MiniAppEditSheet';
import { MiniAppGridTile, MiniAppIconTile, type MiniAppShownCard } from '../components/MiniAppIconTile';
import { ENTER, enterDelay, PRESS } from '../components/motion';
import { useCloudMiniApps } from '../hooks/useCloudMiniApps';
import { useMiniAppOpener, type MiniAppOpenOutcome } from '../hooks/useMiniAppOpener';

const ICON_URL_MAX = 2048;

const DOU_PAGES = IN_APP_PAGES.filter(page => page.surface === 'miniApp');

export const MiniAppGridPage = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigateWithTransition();
    const miniApps = useCloudMiniApps();
    const { cloudId, cloudName, isOwner, active, newestFirst, isMine } = miniApps;
    const [editingId, setEditingId] = useState<string | null>(null);
    const editing = miniApps.mine.find(app => app.id === editingId) ?? null;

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

    const openDouPage = async (appId: string) => {
        try {
            const url = await resolveSubWebViewAppUrl({ appId, query: '' }, isDevBuild() ? 'dev' : 'prod');
            if (!url) throw new Error(`No page for ${appId}`);
            await openSubWebView({ url, appId });
        } catch {
            toast({ title: t('miniApps.openFailed'), variant: 'destructive' });
        }
    };

    const press = (app: DomainMiniApp, { name, icon }: MiniAppShownCard) => {
        const shownIcon = icon && icon.startsWith('https://') && icon.length <= ICON_URL_MAX ? icon : undefined;
        if (app.status === 'active') {
            opener.open(app, {
                name,
                ...(shownIcon ? { icon: shownIcon } : {}),
                ...(isMine(app) ? { mine: true } : {}),
            });
        } else if (isMine(app)) navigate(ROUTES.miniApps.manage);
    };

    return (
        <div className="flex h-screen flex-col overflow-hidden bg-background">
            <header className="flex min-h-[calc(var(--safe-top,0px)+4rem)] shrink-0 items-center justify-between px-4 pb-2 pt-[calc(var(--safe-top,0px)+0.5rem)]">
                <h1 className="text-[28px] font-bold leading-[25px] tracking-[-0.5px] text-brand-ink dark:text-foreground">
                    {t('miniApps.title')}
                </h1>
                {cloudId !== null && (
                    <button
                        type="button"
                        onClick={() => navigate(ROUTES.miniApps.manage)}
                        className={cn(
                            'flex h-9 items-center rounded-full border border-border px-3 text-[14px] text-foreground',
                            PRESS
                        )}
                    >
                        {t('miniApps.mine.entry')}
                    </button>
                )}
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto">
                {cloudId !== null && (
                    <button
                        type="button"
                        onClick={() => navigate(ROUTES.miniApps.register)}
                        className={cn(
                            'group mx-4 mb-2 mt-1 flex w-[calc(100%-2rem)] items-center gap-3 rounded-[16px] bg-primary/10 px-4 py-3.5 text-left active:bg-primary/15',
                            PRESS,
                            ENTER,
                            'active:scale-[0.98]'
                        )}
                    >
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="text-[16px] font-semibold text-foreground">
                                {t('miniApps.banner.title')}
                            </span>
                            <span className="truncate text-[13px] text-description">
                                {t('miniApps.banner.description')}
                            </span>
                        </span>
                        <IconChevronRight className="size-[18px] shrink-0 text-description transition-transform duration-200 ease-out group-active:translate-x-0.5 motion-reduce:transition-none" />
                    </button>
                )}

                <h2 className="flex h-12 items-center px-4 text-[18px] font-bold text-foreground">
                    {t('miniApps.all')}
                </h2>

                <ul
                    className="grid grid-cols-3 gap-x-2 gap-y-3 px-3"
                    aria-busy={miniApps.isLoading || undefined}
                    aria-label={miniApps.isLoading ? t('miniApps.state.loading') : t('miniApps.all')}
                >
                    {DOU_PAGES.map((page, index) => (
                        <li key={page.appId} className={cn('min-w-0', ENTER)} style={enterDelay(index)}>
                            <MiniAppGridTile
                                tileId={page.appId}
                                name={t(page.titleKey)}
                                badge="dou"
                                onPress={() => void openDouPage(page.appId)}
                            />
                        </li>
                    ))}
                    {cloudId !== null &&
                        !miniApps.isLoading &&
                        !miniApps.isError &&
                        newestFirst.map((app, index) => (
                            <li
                                key={app.id}
                                className={cn('min-w-0', ENTER)}
                                style={enterDelay(DOU_PAGES.length + index)}
                            >
                                <MiniAppIconTile
                                    cloudId={cloudId}
                                    app={app}
                                    mine={isMine(app)}
                                    disabled={app.status !== 'active' && !isMine(app)}
                                    onPress={card => press(app, card)}
                                />
                            </li>
                        ))}
                    {miniApps.isLoading &&
                        [0, 1, 2].map(slot => (
                            <li key={slot} aria-hidden="true" className="flex flex-col items-center gap-2 py-2">
                                <span className="size-16 animate-pulse rounded-[18px] bg-muted" />
                                <span className="h-3 w-14 animate-pulse rounded-full bg-muted" />
                            </li>
                        ))}
                </ul>

                {miniApps.isError && (
                    <div className={cn('flex flex-col items-center gap-2.5 px-4 py-5 text-center', ENTER)}>
                        <span className="text-[15px] text-description">{t('miniApps.state.loadFailed')}</span>
                        <Button type="button" variant="outline" size="sm" onClick={miniApps.retry}>
                            {t('miniApps.state.retry')}
                        </Button>
                    </div>
                )}
                <BottomNavSpacer />
            </div>

            {cloudId !== null && (
                <MiniAppEditSheet
                    editing={editing}
                    onClose={() => setEditingId(null)}
                    onSave={(target, patch) => miniApps.updateMiniApp(cloudId, target.id, patch)}
                    onRemove={target => miniApps.removeMiniApp(cloudId, target.id)}
                />
            )}
            <MiniAppConsentDialog pending={opener.pendingConsent} onAnswer={opener.answerConsent} />
        </div>
    );
};
