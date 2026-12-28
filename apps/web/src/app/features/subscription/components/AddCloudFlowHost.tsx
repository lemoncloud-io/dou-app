import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { CloudView } from '@lemoncloud/chatic-backend-api';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';
import { CloudAvatar, Text, TextField } from '@chatic/design-system-components-mobile';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { useUpdateCloudProfile } from '../../../hooks';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { useAddCloudRequest } from '../../../stores/useAddCloudRequest';
import {
    canRetryCloudSetup,
    CLOUD_NAME_MAX,
    cloudNameLength,
    isCloudEnterable,
    resolveCloudRowState,
} from '../../../utils';
import { CreatePlaceDialog } from '../../home/components/CreatePlaceDialog';
import { StepFlowDialog, type StepFlowNotice, type StepFlowStep } from '../../../ui/components/StepFlowDialog';
import {
    useAddCloud,
    useCloudQuota,
    useCloudSetupRecheck,
    useNewCloudSetup,
    usePlanCatalog,
    useRefreshCloudQuota,
} from '../hooks';
import { hasHigherTier, planDisplayName } from '../lib';
import { AddCloudLimitDialog } from './AddCloudLimitDialog';

type Stage = 'confirm' | 'preparing' | 'ready' | 'failed' | 'name' | 'done' | 'place';

interface CreatedCloud {
    id: string;
    status?: CloudView['status'];
}

interface StageNotice extends StepFlowNotice {
    stage: Stage;
}

const AddCloudFlow = () => {
    const { t, i18n } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigateWithTransition();
    const closeAddCloud = useAddCloudRequest(s => s.closeAddCloud);
    const { canAdd, reason, used, limit, isLoading, isFetching } = useCloudQuota();
    const { currentPlan, catalogPlans } = usePlanCatalog();
    const addCloud = useAddCloud();
    const refreshQuota = useRefreshCloudQuota();
    const { mutateAsync: saveCloudName } = useUpdateCloudProfile();
    const { switchCloud } = runtime.session.useSwitchCloudSession();

    const [stage, setStage] = useState<Stage>('confirm');
    const [started, setStarted] = useState(false);
    const [offered, setOffered] = useState(false);
    const [countBefore, setCountBefore] = useState<number | null>(null);
    const [created, setCreated] = useState<CreatedCloud | null>(null);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<StageNotice | null>(null);
    const [name, setName] = useState('');
    const [savedName, setSavedName] = useState('');
    const [staleFailure, setStaleFailure] = useState<number | null>(null);

    const { cloud, retry: retrySetup } = useNewCloudSetup(created?.id);
    const isStaleFailure = cloud?.status === 'error' && staleFailure !== null && cloud.updatedAt === staleFailure;
    const tracked = cloud && !isStaleFailure ? cloud : created;
    const setupState = tracked?.status ? resolveCloudRowState(tracked) : 'provisioning';

    useCloudSetupRecheck(stage === 'preparing');

    if (stage === 'preparing' && isCloudEnterable(setupState)) setStage('ready');
    if (stage === 'preparing' && setupState === 'setupFailed') setStage('failed');
    if (stage === 'failed' && isCloudEnterable(setupState)) setStage('ready');
    if (stage === 'failed' && cloud && !isStaleFailure && setupState === 'provisioning') setStage('preparing');

    const isSettled = !isLoading && !isFetching;
    if (!offered && isSettled && canAdd) setOffered(true);
    const isLimitReached = !started && isSettled && !canAdd && reason === 'limitReached';

    useEffect(() => {
        if (!isSettled || started || canAdd) return;

        logger.warn('CLOUD', 'add cloud blocked by quota', { reason, limit });

        if (reason === 'notEntitled') {
            closeAddCloud();
            navigate(ROUTES.subscription.plans);
            return;
        }
        if (reason === 'limitReached') return;

        toast({ title: t('addAccount.subscriptionCanceled'), variant: 'destructive' });
        closeAddCloud();
    }, [isSettled, started, canAdd, reason, limit, t, toast, closeAddCloud, navigate]);

    const create = async () => {
        if (busy) return;
        setBusy(true);
        setNotice(null);
        setCountBefore(used);
        setStarted(true);
        try {
            const made = await addCloud();
            logger.info('CLOUD', 'cloud created');
            if (!made.id) throw new Error('the created cloud has no id');
            setCreated({ id: made.id, status: made.status });
            setStage('preparing');
        } catch (error) {
            logger.error('CLOUD', 'cloud creation failed', { error });
            setNotice({ stage: 'confirm', variant: 'error', message: t('addAccount.addFailed') });
            setCountBefore(null);
            setStarted(false);
            refreshQuota();
        } finally {
            setBusy(false);
        }
    };

    const retry = async () => {
        if (busy || !created) return;
        setBusy(true);
        setNotice(null);
        try {
            const retried = await retrySetup();
            if (!retried.status || retried.status === 'error') throw new Error('the setup retry was refused');
            setStaleFailure(cloud?.status === 'error' ? (cloud.updatedAt ?? null) : null);
            setCreated({ id: created.id, status: retried.status });
            setStage('preparing');
        } catch (error) {
            logger.error('CLOUD', 'cloud setup retry failed', { error, data: { cloudId: created.id } });
            setNotice({ stage: 'failed', variant: 'error', message: t('mypage.cloudManage.hub.retryFailed') });
        } finally {
            setBusy(false);
        }
    };

    const trimmedName = name.trim();
    const nameLength = cloudNameLength(trimmedName);
    const isValidName = nameLength >= 1 && nameLength <= CLOUD_NAME_MAX;

    const saveName = async () => {
        if (busy || !created || !isValidName) return;
        setBusy(true);
        setNotice(null);
        try {
            const saved = await saveCloudName({ id: created.id, name: trimmedName });
            setSavedName(saved.name ?? trimmedName);
            setStage('done');
        } catch (error) {
            logger.error('CLOUD', 'cloud name was not saved', { error, data: { cloudId: created.id } });
            setNotice({ stage: 'name', variant: 'error', message: t('addCloud.nameSaveError') });
        } finally {
            setBusy(false);
        }
    };

    const startFirstPlace = async () => {
        if (busy || !created) return;
        setBusy(true);
        setNotice(null);
        try {
            await switchCloud(created.id);
            setStage('place');
        } catch (error) {
            logger.warn('CLOUD', 'could not enter the new cloud', { error, data: { cloudId: created.id } });
            setNotice({ stage: 'done', variant: 'error', message: t('addCloud.enterError') });
        } finally {
            setBusy(false);
        }
    };

    if (isLimitReached) {
        return (
            <AddCloudLimitDialog
                open
                limit={limit ?? 0}
                canChangePlan={hasHigherTier(currentPlan, catalogPlans)}
                onClose={closeAddCloud}
                onChangePlan={() => {
                    closeAddCloud();
                    navigate(ROUTES.subscription.plans);
                }}
                onManageSubscription={() => {
                    closeAddCloud();
                    navigate(ROUTES.subscription.root);
                }}
            />
        );
    }

    if (!started && (!canAdd || (!isSettled && !offered))) return null;

    if (stage === 'place') {
        return <CreatePlaceDialog open onOpenChange={next => !next && closeAddCloud()} />;
    }

    const from = countBefore ?? used;
    const planName = planDisplayName(currentPlan, i18n.language.startsWith('ko'));
    const facts: { label: string; value: string }[] = [
        ...(planName ? [{ label: t('addCloud.planLabel'), value: planName }] : []),
        {
            label: t('addCloud.countLabel'),
            value:
                limit === null
                    ? t('addCloud.countChange', { from, to: from + 1 })
                    : t('addCloud.countChangeOfMax', { from, to: from + 1, max: limit }),
        },
        { label: t('addCloud.timeLabel'), value: t('addCloud.timeValue') },
    ];

    const confirmStep: StepFlowStep = {
        key: 'confirm',
        order: 1,
        heading: t('addCloud.confirmTitle'),
        description: t('addCloud.confirmSubtitle'),
        primary: { label: t('addCloud.create'), onClick: () => void create(), disabled: !isSettled },
        body: (
            <dl className="mx-[18px] flex flex-col gap-3 rounded-2xl border border-input-border px-4 py-4">
                {facts.map(fact => (
                    <div key={fact.label} className="flex items-start justify-between gap-4">
                        <dt>
                            <Text variant="callout" className="text-description">
                                {fact.label}
                            </Text>
                        </dt>
                        <dd className="text-right">
                            <Text variant="callout" className="text-foreground">
                                {fact.value}
                            </Text>
                        </dd>
                    </div>
                ))}
            </dl>
        ),
    };

    const preparingStep: StepFlowStep = {
        key: 'preparing',
        order: 2,
        heading: t('addCloud.preparingTitle'),
        description: t('addCloud.preparingSubtitle'),
        primary: { label: t('addCloud.close'), onClick: closeAddCloud },
        body: (
            <div role="status" aria-label={t('addCloud.preparingTitle')} className="flex justify-center py-6">
                <CloudAvatar name="" size="xl" className="animate-pulse motion-reduce:animate-none" />
            </div>
        ),
    };

    const readyStep: StepFlowStep = {
        key: 'ready',
        order: 3,
        heading: t('addCloud.readyTitle'),
        description: t('addCloud.readySubtitle'),
        primary: { label: t('addCloud.nameIt'), onClick: () => setStage('name') },
        secondary: { label: t('stepFlow.later'), onClick: () => setStage('done') },
    };

    const canRetry = !cloud || canRetryCloudSetup(cloud);
    const failedStep: StepFlowStep = {
        key: 'failed',
        order: 3,
        heading: t('addCloud.failedTitle'),
        description: canRetry ? t('addCloud.failedSubtitle') : t('addCloud.failedNoRetrySubtitle'),
        primary: canRetry
            ? { label: t('mypage.cloudManage.hub.retry'), onClick: () => void retry() }
            : { label: t('addCloud.close'), onClick: closeAddCloud },
    };

    const nameStep: StepFlowStep = {
        key: 'name',
        order: 4,
        heading: t('addCloud.nameTitle'),
        description: t('addCloud.nameSubtitle'),
        onBack: () => {
            setNotice(null);
            setStage('ready');
        },
        primary: { label: t('addCloud.saveName'), onClick: () => void saveName(), disabled: !isValidName },
        body: (
            <>
                <div className="flex justify-center">
                    <CloudAvatar name={trimmedName} size="xl" />
                </div>
                <TextField
                    label={t('mypage.cloudManage.edit.nameLabel')}
                    required
                    value={name}
                    onChange={setName}
                    maxLength={CLOUD_NAME_MAX}
                    enforceMaxLength={false}
                    description={t('mypage.cloudManage.edit.nameHelper', { max: CLOUD_NAME_MAX })}
                    error={
                        nameLength > CLOUD_NAME_MAX
                            ? t('mypage.cloudManage.edit.nameHelper', { max: CLOUD_NAME_MAX })
                            : undefined
                    }
                />
            </>
        ),
    };

    const doneStep: StepFlowStep = {
        key: 'done',
        order: 5,
        heading: savedName ? t('addCloud.doneTitle', { name: savedName }) : t('addCloud.doneTitleUnnamed'),
        description: t('addCloud.doneSubtitle'),
        primary: { label: t('addCloud.firstPlace'), onClick: () => void startFirstPlace() },
        secondary: { label: t('stepFlow.later'), onClick: closeAddCloud },
    };

    const steps: Record<Exclude<Stage, 'place'>, StepFlowStep> = {
        confirm: confirmStep,
        preparing: preparingStep,
        ready: readyStep,
        failed: failedStep,
        name: nameStep,
        done: doneStep,
    };

    return (
        <StepFlowDialog
            open
            title={t('addAccount.title')}
            step={steps[stage]}
            busy={busy}
            dirty={(stage === 'name' || stage === 'ready') && trimmedName.length > 0}
            exit={{
                title: t('addCloud.exitTitle'),
                description: t('addCloud.exitDescription'),
                leaveLabel: t('addCloud.exitLeave'),
                continueLabel: t('addCloud.exitContinue'),
            }}
            notice={notice?.stage === stage ? notice : null}
            closeLabel={t('common.close')}
            onExit={closeAddCloud}
        />
    );
};

export const AddCloudFlowHost = () => {
    const isOpen = useAddCloudRequest(s => s.isOpen);
    return isOpen ? <AddCloudFlow /> : null;
};
