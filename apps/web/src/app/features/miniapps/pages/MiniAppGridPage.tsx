import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { IconChevronRight, IconSearch } from '@chatic/design-system-assets/icons';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { BottomNavSpacer } from '../../../ui/components/BottomNavSpacer';
import { MiniAppFavoritesCard } from '../components/MiniAppFavoritesCard';
import { MiniAppGrid, MiniAppLoadFailed } from '../components/MiniAppGrid';
import { MiniAppLauncherDialogs } from '../components/MiniAppLauncherDialogs';
import { ENTER, PRESS } from '../components/motion';
import { useCloudMiniApps } from '../hooks/useCloudMiniApps';
import { useMiniAppLauncher } from '../hooks/useMiniAppLauncher';

export const MiniAppGridPage = () => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const miniApps = useCloudMiniApps();
    const { cloudId } = miniApps;
    const launcher = useMiniAppLauncher(miniApps);

    return (
        <div className="flex h-screen flex-col overflow-hidden bg-background">
            <header className="flex min-h-[calc(var(--safe-top,0px)+4rem)] shrink-0 items-center justify-between px-4 pb-2 pt-[calc(var(--safe-top,0px)+0.5rem)]">
                <h1 className="text-display font-bold leading-[25px] tracking-[-0.5px] text-brand dark:text-foreground">
                    {t('miniApps.title')}
                </h1>
                <div className="flex shrink-0 items-center gap-1">
                    <button
                        type="button"
                        aria-label={t('miniApps.search.entry')}
                        onClick={() => navigate(ROUTES.miniApps.search)}
                        className={cn('flex size-10 items-center justify-center text-foreground', PRESS)}
                    >
                        <IconSearch className="size-6" strokeWidth={2} />
                    </button>
                    {cloudId !== null && (
                        <button
                            type="button"
                            onClick={() => navigate(ROUTES.miniApps.manage)}
                            className={cn(
                                'flex h-9 items-center rounded-full border border-border px-3 text-footnote text-foreground',
                                PRESS
                            )}
                        >
                            {t('miniApps.mine.entry')}
                        </button>
                    )}
                </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto">
                {cloudId !== null && (
                    <button
                        type="button"
                        onClick={() => navigate(ROUTES.miniApps.register)}
                        className={cn(
                            'group mx-4 mb-2 mt-1 flex w-[calc(100%-2rem)] items-center gap-3 rounded-2xl bg-primary/10 px-4 py-3.5 text-left active:bg-primary/15',
                            PRESS,
                            ENTER,
                            'active:scale-[0.98]'
                        )}
                    >
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="text-body font-semibold text-foreground">
                                {t('miniApps.banner.title')}
                            </span>
                            <span className="truncate text-caption text-muted-foreground">
                                {t('miniApps.banner.description')}
                            </span>
                        </span>
                        <IconChevronRight className="size-[18px] shrink-0 text-muted-foreground transition-transform duration-200 ease-out group-active:translate-x-0.5 motion-reduce:transition-none" />
                    </button>
                )}

                {!launcher.arranging.arrangement.favoritesOff && (
                    <MiniAppFavoritesCard
                        tiles={launcher.favoriteTiles}
                        onMore={() => navigate(ROUTES.miniApps.favorites)}
                    />
                )}

                <div className="flex h-12 items-center justify-between px-4">
                    <h2 className="text-heading font-bold text-foreground">{t('miniApps.all')}</h2>
                    {!miniApps.isLoading && !miniApps.isError && (
                        <button
                            type="button"
                            onClick={() => navigate(ROUTES.miniApps.arrange)}
                            className={cn('-mr-1 min-h-10 px-1 text-callout text-muted-foreground', PRESS)}
                        >
                            {t('miniApps.arrange.entry')}
                        </button>
                    )}
                </div>

                <MiniAppGrid tiles={launcher.shownTiles} label={t('miniApps.all')} isLoading={miniApps.isLoading} />

                {!miniApps.isLoading && !miniApps.isError && launcher.shownTiles.length === 0 && (
                    <p role="status" className={cn('px-6 py-8 text-center text-callout text-muted-foreground', ENTER)}>
                        {t('miniApps.arrange.allHidden')}
                    </p>
                )}

                {miniApps.isError && <MiniAppLoadFailed onRetry={miniApps.retry} />}
                <BottomNavSpacer />
            </div>

            <MiniAppLauncherDialogs launcher={launcher} />
        </div>
    );
};
