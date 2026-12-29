import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import { cn } from '@chatic/design-system-primitives';
import { Button } from '@chatic/design-system-components-mobile';
import { MenuCard } from '@chatic/design-system-patterns-mobile';
import { IconChevronRight } from '@chatic/design-system-assets/icons';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components/PageHeader';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { MiniAppEditSheet } from '../components/MiniAppEditSheet';
import { MiniAppStatusChip, hostOf } from '../components/MiniAppParts';
import { ENTER, enterDelay } from '../components/motion';
import { useCloudMiniApps } from '../hooks/useCloudMiniApps';

export const MyMiniAppsPage = () => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const miniApps = useCloudMiniApps();
    const { cloudId, mine } = miniApps;
    const [editingId, setEditingId] = useState<string | null>(null);

    if (cloudId === null) return <Navigate to={ROUTES.miniApps.root} replace />;

    const editing = mine.find(app => app.id === editingId) ?? null;

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t('miniApps.mine.title')} />
            </div>

            <div className="flex flex-col gap-4 px-4 pb-8 pt-3">
                {miniApps.isLoading ? (
                    <p role="status" className="px-1.5 py-3 text-footnote text-muted-foreground">
                        {t('miniApps.state.loading')}
                    </p>
                ) : miniApps.isError ? (
                    <div className="flex flex-col items-center gap-2.5 py-3 text-center">
                        <span className="text-callout text-muted-foreground">{t('miniApps.state.loadFailed')}</span>
                        <Button type="button" variant="outline" size="sm" onClick={miniApps.retry}>
                            {t('miniApps.state.retry')}
                        </Button>
                    </div>
                ) : mine.length === 0 ? (
                    <div className={cn('flex flex-col items-center gap-2.5 pt-5 text-center', ENTER)}>
                        <span className="text-body text-foreground">{t('miniApps.mine.empty')}</span>
                        <Button type="button" size="sm" onClick={() => navigate(ROUTES.miniApps.register)}>
                            {t('miniApps.banner.title')}
                        </Button>
                    </div>
                ) : (
                    <MenuCard>
                        {mine.map((app, index) => (
                            <button
                                key={app.id}
                                type="button"
                                data-mini-app-id={app.id}
                                onClick={() => setEditingId(app.id)}
                                style={enterDelay(index)}
                                className={cn(
                                    'group flex min-h-[60px] w-full items-center gap-2.5 px-4 text-left transition-colors duration-150 active:bg-muted/50 motion-reduce:transition-none',
                                    ENTER
                                )}
                            >
                                <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
                                    <span className="flex min-w-0 items-center gap-1.5">
                                        <MiniAppStatusChip status={app.status} />
                                        <span className="truncate text-body text-foreground">{app.name}</span>
                                    </span>
                                    <span className="truncate text-caption text-muted-foreground">
                                        {hostOf(app.url)}
                                    </span>
                                </span>
                                <IconChevronRight className="size-[18px] shrink-0 text-muted-foreground transition-transform duration-200 ease-out group-active:translate-x-0.5 motion-reduce:transition-none" />
                            </button>
                        ))}
                    </MenuCard>
                )}
            </div>
            <SafeAreaBottomSpacer />

            <MiniAppEditSheet
                editing={editing}
                onClose={() => setEditingId(null)}
                onSave={(target, patch) => miniApps.updateMiniApp(cloudId, target.id, patch)}
                onRemove={target => miniApps.removeMiniApp(cloudId, target.id)}
            />
        </div>
    );
};
