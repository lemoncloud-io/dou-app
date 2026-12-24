import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import { MINI_APP_LINK_NAME_MAX } from '@chatic/mini-app-protocol';
import { cn } from '@chatic/design-system-primitives';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { Button, TextField } from '@chatic/design-system-components-mobile';
import { AlertDialog } from '@chatic/design-system-patterns-mobile';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components/PageHeader';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { MiniAppTile } from '../components/MiniAppParts';
import { NOTE_IN, POP } from '../components/motion';
import { useCloudMiniApps } from '../hooks/useCloudMiniApps';
import { useMiniAppRegister } from '../hooks/useMiniAppRegister';

const NOTE = 'mx-4 rounded-[12px] px-3.5 py-3 text-[14px] leading-[1.5]';

export const MiniAppRegisterPage = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigateWithTransition();
    const miniApps = useCloudMiniApps();
    const [leaving, setLeaving] = useState(false);
    const form = useMiniAppRegister(miniApps, () => {
        toast({ title: t('miniApps.register.done') });
        navigate(ROUTES.miniApps.root, { replace: true });
    });

    if (miniApps.cloudId === null) return <Navigate to={ROUTES.miniApps.root} replace />;

    const messageFor = (field: 'name' | 'url') =>
        form.error?.field === field ? t(form.error.key, form.error.values) : undefined;

    const back = () => {
        if (form.step === 2) form.backToLink();
        else if (form.hasInput) setLeaving(true);
        else navigate(-1);
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t('miniApps.register.title')} onBack={back} />
            </div>

            <form
                className="flex min-h-0 flex-1 flex-col"
                onSubmit={event => {
                    event.preventDefault();
                    if (form.step === 2) void form.submit();
                    else if (form.readFailed) form.enterByHand();
                    else void form.readLink();
                }}
            >
                <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-6 pt-3">
                    <div className="flex flex-col gap-2 px-4">
                        <p className="text-[13px] font-semibold text-description">
                            {t('miniApps.register.step', { step: form.step })}
                        </p>
                        <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-muted">
                            <div
                                className={cn(
                                    'h-full rounded-full bg-primary transition-[width] duration-300 ease-out motion-reduce:transition-none',
                                    form.step === 1 ? 'w-1/2' : 'w-full'
                                )}
                            />
                        </div>
                    </div>

                    {form.step === 1 ? (
                        <div
                            key="link"
                            className="flex flex-col gap-4 duration-300 ease-out animate-in fade-in-0 motion-reduce:animate-none"
                        >
                            <div className="flex flex-col gap-1.5 px-4">
                                <h2 className="text-[20px] font-bold text-foreground">
                                    {t('miniApps.register.linkHeading')}
                                </h2>
                                <p className="text-[14px] leading-[1.5] text-description">
                                    {t('miniApps.register.linkBody')}
                                </p>
                            </div>
                            <TextField
                                id="mini-app-register-url"
                                label={t('miniApps.register.urlLabel')}
                                type="url"
                                inputMode="url"
                                autoCapitalize="off"
                                autoCorrect="off"
                                value={form.url}
                                onChange={form.setUrl}
                                placeholder="https://"
                                error={messageFor('url')}
                            />
                            {form.reading && (
                                <p
                                    role="status"
                                    className={cn(
                                        NOTE,
                                        'animate-pulse bg-muted text-description motion-reduce:animate-none'
                                    )}
                                >
                                    {t('miniApps.register.reading')}
                                </p>
                            )}
                            {form.readFailed && (
                                <p role="status" className={cn(NOTE, NOTE_IN, 'bg-muted text-foreground')}>
                                    {t('miniApps.register.readFailed')}
                                </p>
                            )}
                        </div>
                    ) : (
                        <div
                            key="details"
                            className="flex flex-col gap-4 duration-300 ease-out animate-in fade-in-0 slide-in-from-right-4 motion-reduce:animate-none"
                        >
                            {form.preview && (
                                <>
                                    <p role="note" className={`${NOTE} bg-muted text-description`}>
                                        {t('miniApps.register.fetched')}
                                    </p>
                                    <div className="flex items-start gap-3 px-4" data-testid="mini-app-preview">
                                        {form.preview.iconSource ? (
                                            <img
                                                src={form.preview.iconSource}
                                                alt=""
                                                aria-hidden="true"
                                                className={cn(
                                                    'size-16 shrink-0 rounded-[18px] bg-muted object-cover shadow-sm',
                                                    POP
                                                )}
                                            />
                                        ) : (
                                            <MiniAppTile
                                                app={{ id: form.url, name: form.name || form.url }}
                                                className={cn('size-16 rounded-[18px] text-[24px] shadow-sm', POP)}
                                            />
                                        )}
                                        {form.preview.description && (
                                            <p className="line-clamp-3 min-w-0 flex-1 break-words text-[14px] leading-[1.5] text-description">
                                                {form.preview.description}
                                            </p>
                                        )}
                                    </div>
                                </>
                            )}
                            <TextField
                                id="mini-app-register-name"
                                label={t('miniApps.register.nameLabel')}
                                value={form.name}
                                onChange={form.setName}
                                maxLength={MINI_APP_LINK_NAME_MAX}
                                enforceMaxLength={false}
                                error={messageFor('name')}
                            />
                            <TextField
                                id="mini-app-register-url"
                                label={t('miniApps.register.urlLabel')}
                                value={form.url}
                                onChange={() => undefined}
                                readOnly
                                error={messageFor('url')}
                            />
                        </div>
                    )}
                </div>

                <div className="shrink-0 px-4 pb-3 pt-2">
                    {form.step === 2 ? (
                        <Button type="submit" fullWidth disabled={form.busy || form.name.trim() === ''}>
                            {t('miniApps.register.submit')}
                        </Button>
                    ) : form.readFailed ? (
                        <Button type="submit" fullWidth>
                            {t('miniApps.register.manual')}
                        </Button>
                    ) : (
                        <Button
                            type="submit"
                            fullWidth
                            disabled={form.reading || form.url.trim() === '' || form.error !== null}
                        >
                            {t('miniApps.register.next')}
                        </Button>
                    )}
                    <SafeAreaBottomSpacer />
                </div>
            </form>

            <AlertDialog
                open={leaving}
                onOpenChange={setLeaving}
                title={t('miniApps.register.leave.title')}
                description={t('miniApps.register.leave.body')}
                cancelLabel={t('miniApps.register.leave.stay')}
                confirmLabel={t('miniApps.register.leave.leave')}
                onConfirm={() => navigate(-1)}
            />
        </div>
    );
};
