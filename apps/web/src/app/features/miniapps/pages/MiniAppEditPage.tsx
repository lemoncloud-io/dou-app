import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useParams } from 'react-router-dom';

import { miniAppSaveProblemOf, type DomainMiniApp } from '@chatic/runtime-react';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { Button } from '@chatic/design-system-components-mobile';
import { AlertDialog } from '@chatic/design-system-patterns-mobile';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components/PageHeader';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { MiniAppDetailsFields } from '../components/MiniAppDetailsFields';
import { MiniAppLoadFailed } from '../components/MiniAppGrid';
import { useCloudMiniApps, type CloudMiniApps } from '../hooks/useCloudMiniApps';
import { useMiniAppDetails } from '../hooks/useMiniAppDetails';

export const MiniAppEditPage = () => {
    const { t } = useTranslation();
    const { id } = useParams();
    const miniApps = useCloudMiniApps();
    const { cloudId, mine } = miniApps;
    const [opened, setOpened] = useState<{ cloudId: string; app: DomainMiniApp } | null>(null);

    const found = mine.find(app => app.id === id);
    if (cloudId !== null && found && opened?.app.id !== found.id) setOpened({ cloudId, app: found });

    if (cloudId === null || (opened && opened.cloudId !== cloudId)) {
        return <Navigate to={ROUTES.miniApps.root} replace />;
    }
    if (opened && opened.app.id === id) {
        return <EditForm key={opened.app.id} cloudId={cloudId} target={opened.app} miniApps={miniApps} />;
    }
    if (!miniApps.isLoading && !miniApps.isError) return <Navigate to={ROUTES.miniApps.root} replace />;

    return (
        <div className="flex min-h-0 flex-1 flex-col bg-background">
            <PageHeader title={t('miniApps.edit.title')} />
            {miniApps.isError ? (
                <MiniAppLoadFailed onRetry={miniApps.retry} />
            ) : (
                <p role="status" className="px-4 py-3 text-footnote text-muted-foreground">
                    {t('miniApps.state.loading')}
                </p>
            )}
        </div>
    );
};

interface EditFormProps {
    cloudId: string;
    target: DomainMiniApp;
    miniApps: CloudMiniApps;
}

type Question = 'leave' | 'private' | 'remove';

const EditForm = ({ cloudId, target, miniApps }: EditFormProps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigateWithTransition();
    const form = useMiniAppDetails(cloudId, target);
    const [question, setQuestion] = useState<Question | null>(null);
    const [removing, setRemoving] = useState(false);
    const held = target.status === 'held';
    const busy = form.busy || removing;

    const save = async () => {
        const saved = await form.save(patch => miniApps.updateMiniApp(cloudId, target.id, patch));
        if (!saved) return;
        toast({ title: t('miniApps.sheet.saved') });
        navigate(-1);
    };

    const remove = async () => {
        if (busy) return;
        setRemoving(true);
        try {
            await miniApps.removeMiniApp(cloudId, target.id);
        } catch (failure) {
            setRemoving(false);
            const refused = miniAppSaveProblemOf(failure) === 'notAllowed';
            toast({
                title: t(refused ? 'miniApps.error.notAllowed' : 'miniApps.sheet.removeFailed'),
                variant: 'destructive',
            });
            return;
        }
        toast({ title: t('miniApps.sheet.removed') });
        navigate(-1);
    };

    const ask = (which: Question) => ({
        open: question === which,
        onOpenChange: (open: boolean) => setQuestion(open ? which : null),
    });

    return (
        <div className="flex min-h-0 flex-1 flex-col bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader
                    title={t('miniApps.edit.title')}
                    onBack={() => {
                        if (busy) return;
                        if (form.isChanged) setQuestion('leave');
                        else navigate(-1);
                    }}
                />
            </div>

            <form
                className="flex min-h-0 flex-1 flex-col"
                onSubmit={event => {
                    event.preventDefault();
                    if (form.turnsPrivate) setQuestion('private');
                    else void save();
                }}
            >
                <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto pb-6 pt-3">
                    {held && (
                        <p
                            role="note"
                            className="mx-4 rounded-lg bg-destructive/10 px-3.5 py-3 text-footnote leading-[1.5] text-destructive"
                        >
                            {t('miniApps.sheet.heldNotice')}
                        </p>
                    )}
                    <MiniAppDetailsFields form={form} url={target.url} urlLocked held={held} />
                    <div className="mx-4 border-t border-border pt-3">
                        <Button
                            type="button"
                            variant="ghost"
                            fullWidth
                            className="text-destructive"
                            disabled={busy}
                            onClick={() => setQuestion('remove')}
                        >
                            {t('miniApps.sheet.remove')}
                        </Button>
                    </div>
                </div>
                <div className="shrink-0 px-4 pb-3 pt-2">
                    <Button type="submit" fullWidth disabled={busy || !form.isChanged || !form.isComplete}>
                        {t('miniApps.edit.save')}
                    </Button>
                    <SafeAreaBottomSpacer />
                </div>
            </form>

            <AlertDialog
                {...ask('leave')}
                title={t('miniApps.edit.leave.title')}
                description={t('miniApps.register.leave.body')}
                cancelLabel={t('miniApps.register.leave.stay')}
                confirmLabel={t('miniApps.register.leave.leave')}
                onConfirm={() => navigate(-1)}
            />
            <AlertDialog
                {...ask('private')}
                title={t('miniApps.edit.private.title')}
                description={t('miniApps.edit.private.body')}
                cancelLabel={t('common.cancel')}
                confirmLabel={t('miniApps.edit.private.confirm')}
                onConfirm={() => void save()}
            />
            <AlertDialog
                {...ask('remove')}
                title={t('miniApps.edit.remove.title', { name: target.name })}
                description={t('miniApps.edit.remove.body')}
                cancelLabel={t('common.cancel')}
                confirmLabel={t('miniApps.edit.remove.confirm')}
                destructive
                onConfirm={() => void remove()}
            />
        </div>
    );
};
