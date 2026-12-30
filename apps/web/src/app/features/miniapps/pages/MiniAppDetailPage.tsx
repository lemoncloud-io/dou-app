import { Heart, LockKeyhole } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Navigate, useParams } from 'react-router-dom';

import { avatarOf, runtime, type DomainMiniApp } from '@chatic/runtime-react';
import { cn } from '@chatic/design-system-primitives';
import { useToastLift } from '@chatic/design-system-primitives/components/ui/toaster';
import { Button } from '@chatic/design-system-components-mobile';

import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components/PageHeader';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { MiniAppLoadFailed } from '../components/MiniAppGrid';
import { MiniAppLauncherDialogs } from '../components/MiniAppLauncherDialogs';
import { MiniAppStatusChip, MiniAppTile } from '../components/MiniAppParts';
import { MiniAppRegistrant } from '../components/MiniAppRegistrant';
import { ENTER, PRESS } from '../components/motion';
import { useCloudMiniApps } from '../hooks/useCloudMiniApps';
import { useMiniAppLauncher } from '../hooks/useMiniAppLauncher';

const dateOf = (timestamp: number): string => {
    const date = new Date(timestamp);
    const two = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}.${two(date.getMonth() + 1)}.${two(date.getDate())}`;
};

const START_BAR_PX = 72;

const CHIP = 'inline-flex h-5 shrink-0 items-center rounded px-1.5 text-micro font-semibold';

const OwnChips = ({ app }: { app: DomainMiniApp }) => {
    const { t } = useTranslation();
    return (
        <>
            <span className={cn(CHIP, 'bg-primary/15 text-primary')}>{t('miniApps.badge.mine')}</span>
            {app.status === 'active' ? (
                <span className={cn(CHIP, 'bg-link/10 text-link')}>{t('miniApps.visibility.public')}</span>
            ) : (
                <MiniAppStatusChip status={app.status} inactiveKey="miniApps.chip.private" />
            )}
        </>
    );
};

export const MiniAppDetailPage = () => {
    const { t } = useTranslation();
    const { id } = useParams();
    const miniApps = useCloudMiniApps();
    const launcher = useMiniAppLauncher(miniApps);
    const { cloudId, isMine } = miniApps;
    const { favorites } = launcher;
    const app = miniApps.apps.find(candidate => candidate.id === id);
    useToastLift(app ? START_BAR_PX : null);

    if (cloudId === null) return <Navigate to={ROUTES.miniApps.root} replace />;
    if (!app) {
        if (!miniApps.isLoading && !miniApps.isError) return <Navigate to={ROUTES.miniApps.root} replace />;
        return (
            <div className="flex min-h-0 flex-1 flex-col bg-background">
                <PageHeader title="" />
                {miniApps.isError ? (
                    <MiniAppLoadFailed onRetry={miniApps.retry} />
                ) : (
                    <p role="status" className="px-4 py-3 text-footnote text-muted-foreground">
                        {t('miniApps.state.loading')}
                    </p>
                )}
            </div>
        );
    }

    const mine = isMine(app);
    const favorite = favorites.ids?.includes(app.id) ?? false;

    return (
        <div className="flex min-h-0 flex-1 flex-col bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader
                    title=""
                    rightAction={
                        favorites.ids && (
                            <button
                                type="button"
                                aria-pressed={favorite}
                                aria-label={t('miniApps.favorites.toggle')}
                                disabled={favorites.busy}
                                onClick={() => void favorites.toggle(app.id, !favorite)}
                                className={cn('-mr-2 flex size-10 items-center justify-center text-foreground', PRESS)}
                            >
                                <Heart size={24} strokeWidth={2} className={cn(favorite && 'fill-current')} />
                            </button>
                        )
                    }
                />
            </div>

            <main className="min-h-0 flex-1 overflow-y-auto pb-6">
                {app.coverUploadId && (
                    <div className="aspect-video w-full overflow-hidden bg-muted">
                        <runtime.avatar.AvatarSource avatar={avatarOf({ cid: cloudId, uploadId: app.coverUploadId })}>
                            {src =>
                                src && (
                                    <img
                                        src={src}
                                        alt=""
                                        draggable={false}
                                        className="size-full object-cover duration-300 animate-in fade-in-0 motion-reduce:animate-none"
                                    />
                                )
                            }
                        </runtime.avatar.AvatarSource>
                    </div>
                )}
                {mine && app.status === 'inactive' && (
                    <p
                        role="note"
                        className="flex min-h-9 items-center justify-center gap-1.5 bg-muted px-4 text-caption text-muted-foreground"
                    >
                        <LockKeyhole aria-hidden="true" size={14} strokeWidth={2} />
                        {t('miniApps.detail.onlyMe')}
                    </p>
                )}

                <div className={cn('flex flex-col gap-5 px-4 pt-4', ENTER)}>
                    <div className="flex items-center gap-3">
                        <MiniAppTile
                            app={app}
                            image={avatarOf({ cid: cloudId, uploadId: app.uploadId })}
                            className="size-12 rounded-xl"
                        />
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <div className="flex min-w-0 items-center gap-1.5">
                                <h2 className="truncate text-heading font-bold text-foreground">{app.name}</h2>
                                {mine && <OwnChips app={app} />}
                            </div>
                            {app.summary && (
                                <p className="break-words text-footnote text-muted-foreground">{app.summary}</p>
                            )}
                        </div>
                    </div>

                    <dl className="flex flex-col gap-1 px-1.5 empty:hidden">
                        {app.createdAt !== undefined && (
                            <div className="flex min-h-7 items-center justify-between gap-4">
                                <dt className="text-caption text-muted-foreground">
                                    {t('miniApps.detail.registeredOn')}
                                </dt>
                                <dd className="text-footnote font-semibold text-foreground">{dateOf(app.createdAt)}</dd>
                            </div>
                        )}
                        <MiniAppRegistrant app={app} label={t('miniApps.detail.registeredBy')} />
                    </dl>

                    {app.description && (
                        <section className="flex flex-col gap-2 rounded-2xl bg-muted/60 p-5">
                            <h3 className="text-body font-bold text-foreground">{t('miniApps.detail.about')}</h3>
                            <p className="whitespace-pre-wrap break-words text-callout leading-[1.6] text-foreground">
                                {app.description}
                            </p>
                        </section>
                    )}
                </div>
            </main>

            <div className="shrink-0">
                <div className="px-4 pb-3 pt-2">
                    <Button
                        type="button"
                        fullWidth
                        disabled={!launcher.canOpen(app)}
                        onClick={() => launcher.press(app)}
                    >
                        {t('miniApps.detail.start')}
                    </Button>
                </div>
                <SafeAreaBottomSpacer />
            </div>
            <MiniAppLauncherDialogs launcher={launcher} />
        </div>
    );
};
