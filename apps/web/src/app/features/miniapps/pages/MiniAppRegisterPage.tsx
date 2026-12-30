import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import { cn } from '@chatic/design-system-primitives';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { Button, TextField } from '@chatic/design-system-components-mobile';
import { AlertDialog } from '@chatic/design-system-patterns-mobile';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components/PageHeader';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { MiniAppDetailsFields } from '../components/MiniAppDetailsFields';
import { useCloudMiniApps } from '../hooks/useCloudMiniApps';
import { useMiniAppRegister } from '../hooks/useMiniAppRegister';

export const MiniAppRegisterPage = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigateWithTransition();
    const miniApps = useCloudMiniApps();
    const [leaving, setLeaving] = useState(false);
    const form = useMiniAppRegister(miniApps, id => {
        toast({ title: t('miniApps.register.done') });
        navigate(ROUTES.miniApps.detail(id), { replace: true });
    });

    if (miniApps.cloudId === null) return <Navigate to={ROUTES.miniApps.root} replace />;

    const back = () => {
        if (form.details.busy) return;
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
                    else form.toDetails();
                }}
            >
                <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-6 pt-3">
                    <div className="flex flex-col gap-2 px-4">
                        <p className="text-caption font-semibold text-muted-foreground">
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
                                <h2 className="text-title font-bold text-foreground">
                                    {t('miniApps.register.linkHeading')}
                                </h2>
                                <p className="text-footnote leading-[1.5] text-muted-foreground">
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
                                error={form.linkError ? t(form.linkError.key, form.linkError.values) : undefined}
                            />
                        </div>
                    ) : (
                        <div
                            key="details"
                            className="flex flex-col gap-6 duration-300 ease-out animate-in fade-in-0 slide-in-from-right-4 motion-reduce:animate-none"
                        >
                            <MiniAppDetailsFields form={form.details} url={form.url} />
                        </div>
                    )}
                </div>

                <div className="shrink-0 px-4 pb-3 pt-2">
                    {form.step === 2 ? (
                        <Button type="submit" fullWidth disabled={form.details.busy || !form.details.isComplete}>
                            {t('miniApps.register.submit')}
                        </Button>
                    ) : (
                        <Button type="submit" fullWidth disabled={form.url.trim() === '' || form.linkError !== null}>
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
