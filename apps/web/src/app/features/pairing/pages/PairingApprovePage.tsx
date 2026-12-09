import { Camera, Check, Loader2, Monitor, Smartphone } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import type { PairingApproveTarget, PairingCheckView } from '@chatic/http';
import { RELAY_CLOUD_ID, runtime } from '@chatic/runtime-react';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { Button, Checkbox, CloudAvatar, TextLink } from '@chatic/design-system-components-mobile';
import { AlertDialog, BottomSheet, ListRow, ModalTopBar } from '@chatic/design-system-patterns-mobile';

import { appBridge } from '../../../bridge';

import {
    useCloudName,
    useCloudSessionCatalog,
    useDevicePairingEnabled,
    useInvitedClouds,
    useIsAccountGuest,
} from '../../../hooks';
import { useJoinedCloudList } from '../../../hooks/useCloudAccess';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { PairingInfoTip } from '../components/PairingInfoTip';
import { QrScannerSheet } from '../components/QrScannerSheet';
import { usePairingApproval } from '../hooks';
import { canScanLive, type LiveQrOpenFailure } from '../lib/liveQrScanner';
import { deviceKindKey } from '../../../utils/deviceKind';
import { formatPairingCode } from '../lib/pairingCode';
import {
    accountTargets,
    cloudCounts,
    pairingClouds,
    singleCloudChoices,
    type PairingCloud,
} from '../lib/pairingTargets';
import { scanPairingQr, type PairingQrScan } from '../lib/scanPairingQr';

export const PairingApprovePage = () => {
    const enabled = useDevicePairingEnabled();
    const paired = runtime.session.useIsPairedSession();
    const isGuest = useIsAccountGuest();
    const { approvesPairing } = runtime.signIn;
    if (!enabled || !approvesPairing || isGuest || paired) return <Navigate to={ROUTES.mypage.root} replace />;
    return <PairingApproveScreen />;
};

const SCAN_MESSAGE: Partial<Record<PairingQrScan['kind'], string>> = {
    oldApp: 'pairing.approve.scanOldApp',
    notOurs: 'pairing.approve.scanNotOurs',
    noQr: 'pairing.approve.scanNoQr',
};

interface ApprovableClouds {
    clouds: PairingCloud[];
    ready: boolean;
    joinedFailed: boolean;
}

const useApprovableClouds = (): ApprovableClouds => {
    const { clouds: owned, hasCloudCatalog } = useCloudSessionCatalog();
    const { invitedClouds, hasReadInvitedClouds } = useInvitedClouds();
    const joined = useJoinedCloudList();
    const cloudName = useCloudName();
    const joinedLoading = joined.isPending && joined.fetchStatus !== 'idle';
    const clouds = pairingClouds(
        owned.filter(cloud => cloud.id !== RELAY_CLOUD_ID),
        joined.isSuccess ? joined.data : invitedClouds
    ).map(cloud => ({ ...cloud, name: cloudName(cloud.id) || cloud.name }));
    return { clouds, ready: hasCloudCatalog && hasReadInvitedClouds && !joinedLoading, joinedFailed: joined.isError };
};

const PairingApproveScreen = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigateWithTransition();
    const { code, setCode, state, error, approve, deny, retry } = usePairingApproval();
    const { clouds, ready: cloudsReady, joinedFailed } = useApprovableClouds();
    const { selectedCloudId } = runtime.session.useSessionSelection();
    const [scanNote, setScanNote] = useState<string | null>(null);
    const [scanning, setScanning] = useState(false);
    const [liveScan, setLiveScan] = useState(false);
    const [cameraRefused, setCameraRefused] = useState(false);

    useEffect(() => {
        if (state.step === 'approved') {
            toast({ title: t('pairing.approve.approved') });
            navigate(-1);
        } else if (state.step === 'denied') {
            toast({ title: t('pairing.approve.denied') });
            navigate(-1);
        }
    }, [state.step, t, toast, navigate]);

    const scan = () => {
        setScanNote(null);
        if (canScanLive()) setLiveScan(true);
        else void scanPhoto();
    };

    const onLiveCode = (scanned: string) => {
        setLiveScan(false);
        setCode(scanned);
    };

    const onLiveUnavailable = (reason: LiveQrOpenFailure) => {
        setLiveScan(false);
        if (reason === 'denied') {
            setScanNote(t('pairing.approve.scanDenied'));
            setCameraRefused(true);
        } else void scanPhoto();
    };

    const scanPhoto = async () => {
        setScanning(true);
        try {
            const result = await scanPairingQr();
            if (result.kind === 'code') setCode(result.code);
            else if (SCAN_MESSAGE[result.kind]) setScanNote(t(SCAN_MESSAGE[result.kind] as string));
        } catch {
            setScanNote(t('pairing.approve.scanNoQr'));
        } finally {
            setScanning(false);
        }
    };

    const check = state.step === 'confirm' || state.step === 'deciding' ? state.check : null;
    const errorLine = error && (
        <p className="text-[14px] text-destructive" role="alert" data-testid="pairing-approve-error">
            {t(`pairing.approve.errors.${error}`)}
        </p>
    );

    if (check) {
        return (
            <ConfirmStep
                check={check}
                clouds={clouds}
                activeCloudId={selectedCloudId}
                cloudsReady={cloudsReady}
                joinedFailed={joinedFailed}
                busy={state.step === 'deciding'}
                error={errorLine}
                onApprove={approve}
                onDeny={deny}
                onClose={() => navigate(-1)}
            />
        );
    }

    return (
        <div className="flex h-full flex-col bg-background">
            <PageHeader title={t('pairing.approve.title')} onBack={() => navigate(-1)} />
            <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 pt-6 pb-10">
                <p className="text-[15px] leading-[1.5] text-foreground">{t('pairing.approve.instruction')}</p>
                <input
                    value={formatPairingCode(code)}
                    onChange={event => setCode(event.target.value)}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="0000-0000"
                    aria-label={t('pairing.approve.codeLabel')}
                    data-testid="pairing-approve-input"
                    disabled={state.step === 'checking'}
                    className="w-full rounded-2xl border border-input-border bg-transparent px-4 py-4 text-center font-mono text-[28px] tracking-[0.12em] text-foreground"
                />
                <Button
                    variant="outline"
                    fullWidth
                    icon={<Camera size={18} aria-hidden />}
                    onClick={scan}
                    disabled={scanning || state.step === 'checking'}
                    data-testid="pairing-approve-scan"
                >
                    {t('pairing.approve.scan')}
                </Button>
                {state.step === 'checking' && <Loader2 className="mx-auto animate-spin" size={24} aria-hidden />}
                {scanNote && <p className="text-[13px] text-description">{scanNote}</p>}
                {errorLine}
                {error === 'unknown' && (
                    <Button
                        variant="ghost"
                        size="sm"
                        className="self-start"
                        onClick={retry}
                        data-testid="pairing-approve-retry"
                    >
                        {t('pairing.code.retry')}
                    </Button>
                )}

                {liveScan && (
                    <QrScannerSheet
                        onCode={onLiveCode}
                        onClose={() => setLiveScan(false)}
                        onUnavailable={onLiveUnavailable}
                    />
                )}
                <AlertDialog
                    open={cameraRefused}
                    onOpenChange={setCameraRefused}
                    title={t('pairing.approve.cameraRefused.title')}
                    description={t('pairing.approve.cameraRefused.description')}
                    cancelLabel={t('common.cancel')}
                    confirmLabel={t('pairing.approve.cameraRefused.settings')}
                    onConfirm={() => {
                        setCameraRefused(false);
                        appBridge.openSettings();
                    }}
                />
                <SafeAreaBottomSpacer />
            </div>
        </div>
    );
};

const ConfirmStep = ({
    check,
    clouds,
    activeCloudId,
    cloudsReady,
    joinedFailed,
    busy,
    error,
    onApprove,
    onDeny,
    onClose,
}: {
    check: PairingCheckView;
    clouds: PairingCloud[];
    activeCloudId: string | null;
    cloudsReady: boolean;
    joinedFailed: boolean;
    busy: boolean;
    error: ReactNode;
    onApprove: (target: PairingApproveTarget) => void;
    onDeny: () => void;
    onClose: () => void;
}) => {
    const { t } = useTranslation();
    const [debugConfirmed, setDebugConfirmed] = useState(false);
    const [pickingCloud, setPickingCloud] = useState(false);
    const isPhone = check.client.platform === 'ios' || check.client.platform === 'android';
    const isDebug = check.purpose === 'debug';
    const targets = accountTargets(clouds);
    const sent = clouds.slice(0, targets.length - 1);
    const left = clouds.length - sent.length;
    const counts = cloudCounts(sent);
    const blocked = busy || (isDebug && !debugConfirmed);
    const device = isPhone ? 'phone' : 'computer';

    const approveOne = (cloudId: string) => {
        setPickingCloud(false);
        onApprove({ type: 'cloud', cloudId });
    };

    return (
        <div className="flex h-full flex-col bg-background" data-testid="pairing-approve-confirm">
            <ModalTopBar onClose={onClose} closeLabel={t('common.close')} />
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pt-2 pb-4">
                <h1 className="px-2 text-[24px] font-bold leading-[1.375] text-foreground">
                    {t(`pairing.approve.question.${device}`)}
                </h1>

                <div className="mt-1 flex items-center gap-3.5 rounded-2xl bg-muted p-4">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-foreground text-background">
                        {isPhone ? <Smartphone size={24} aria-hidden /> : <Monitor size={24} aria-hidden />}
                    </span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                        <span
                            className="truncate text-[16px] font-bold text-foreground"
                            data-testid="pairing-approve-client"
                        >
                            {t(deviceKindKey({ ...check.client, purpose: check.purpose }))}
                        </span>
                        <span className="text-[13px] text-description">{t(`pairing.approve.justShown.${device}`)}</span>
                    </span>
                </div>

                <section className="flex flex-col gap-2" aria-labelledby="pairing-can-use">
                    <h2 id="pairing-can-use" className="px-1 text-[13px] font-normal text-description">
                        {t(`pairing.approve.canUse.${device}`)}
                    </h2>
                    <ul
                        className="flex flex-col gap-2 rounded-2xl border border-input-border px-4 py-3.5 text-[14px] leading-5 text-foreground"
                        data-testid="pairing-approve-scope"
                    >
                        <li className="flex gap-2">
                            <Check size={18} className="mt-px shrink-0 text-primary" aria-hidden />
                            {t('pairing.approve.home')}
                        </li>
                        {!cloudsReady && (
                            <li className="flex gap-2 text-description" data-testid="pairing-approve-clouds-loading">
                                <Loader2 size={18} className="mt-px shrink-0 animate-spin" aria-hidden />
                                {t('pairing.approve.cloudsLoading')}
                            </li>
                        )}
                        {cloudsReady && sent.length > 0 && (
                            <li className="flex gap-2">
                                <Check size={18} className="mt-px shrink-0 text-primary" aria-hidden />
                                {t('pairing.approve.clouds', {
                                    count: sent.length,
                                    parts: [
                                        counts.owned > 0 && t('pairing.approve.cloudsOwned', { count: counts.owned }),
                                        counts.invited > 0 &&
                                            t('pairing.approve.cloudsJoined', { count: counts.invited }),
                                    ]
                                        .filter(Boolean)
                                        .join(' · '),
                                })}
                            </li>
                        )}
                    </ul>
                    {cloudsReady && left > 0 && (
                        <p className="px-1 text-[13px] text-description" data-testid="pairing-approve-clouds-left">
                            {t('pairing.approve.cloudsLeft', { count: left })}
                        </p>
                    )}
                    {cloudsReady && joinedFailed && (
                        <p className="px-1 text-[13px] text-description" data-testid="pairing-approve-joined-failed">
                            {t('pairing.approve.joinedFailed')}
                        </p>
                    )}
                </section>

                {clouds.length > 0 && (
                    <div className="px-1">
                        <PairingInfoTip
                            label={t(`pairing.approve.shared.${device}`)}
                            buttonLabel={t('pairing.approve.sharedWhy')}
                            tip={t('pairing.approve.sharedTip')}
                            testId="pairing-approve-shared"
                        />
                    </div>
                )}

                {isDebug && (
                    <div
                        className="flex flex-col gap-3 rounded-2xl bg-destructive/10 px-4 py-3"
                        data-testid="pairing-approve-debug"
                    >
                        <p className="text-[14px] text-destructive">{t('pairing.approve.debugWarning')}</p>
                        <label className="flex items-center gap-2 text-[14px] text-foreground">
                            <Checkbox
                                checked={debugConfirmed}
                                onCheckedChange={setDebugConfirmed}
                                label={t('pairing.approve.debugConfirm')}
                            />
                            <span aria-hidden>{t('pairing.approve.debugConfirm')}</span>
                        </label>
                    </div>
                )}
            </div>

            <div className="flex flex-col gap-2 px-4 pb-4">
                {error}
                <p className="px-1 text-[13px] leading-[1.45] text-destructive">{t('pairing.approve.onlyYours')}</p>
                <Button
                    size="lg"
                    fullWidth
                    onClick={() => onApprove(targets)}
                    disabled={blocked || !cloudsReady}
                    loading={busy}
                    data-testid="pairing-approve-submit"
                >
                    {t('pairing.approve.signIn')}
                </Button>
                {clouds.length > 0 && (
                    <TextLink
                        className="h-11 underline"
                        onClick={() => setPickingCloud(true)}
                        disabled={blocked || !cloudsReady}
                        data-testid="pairing-approve-one-cloud"
                    >
                        {t('pairing.approve.oneCloud')}
                    </TextLink>
                )}
                <Button variant="ghost" fullWidth onClick={onDeny} disabled={busy} data-testid="pairing-approve-deny">
                    {t('pairing.approve.deny')}
                </Button>
                <SafeAreaBottomSpacer />
            </div>

            <BottomSheet
                open={pickingCloud}
                onOpenChange={setPickingCloud}
                title={t('pairing.approve.pickTitle')}
                description={t('pairing.approve.pickBody')}
                closeLabel={t('common.close')}
            >
                <p aria-hidden className="px-5 pb-2 text-[14px] leading-[1.5] text-description">
                    {t('pairing.approve.pickBody')}
                </p>
                <ul className="pb-4" data-testid="pairing-approve-cloud-list">
                    {singleCloudChoices(clouds, activeCloudId).map(cloud => (
                        <li key={cloud.id}>
                            <ListRow
                                leading={<CloudAvatar name={cloud.name || cloud.id} size="md" />}
                                title={cloud.name || cloud.id}
                                subtitle={cloud.kind === 'owned' ? t('pairing.done.owned') : t('pairing.done.joined')}
                                onClick={() => approveOne(cloud.id)}
                                data-testid={`pairing-target-${cloud.id}`}
                            />
                        </li>
                    ))}
                </ul>
            </BottomSheet>
        </div>
    );
};
