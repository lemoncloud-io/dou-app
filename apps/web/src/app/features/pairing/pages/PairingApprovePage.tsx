import { Camera, Check, Loader2, Monitor, Smartphone } from 'lucide-react';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import {
    accountTargets,
    approveTargetOf,
    choosable,
    cloudCounts,
    formatPairingCode,
    formatRemaining,
    initialPick,
    isEveryPicked,
    MAX_PAIRING_TARGETS,
    type PairingCloud,
    pairingClouds,
    type PairingDecision,
    pickButton,
    pickedTargets,
    singleCloudChoices,
    toggleAllPicks,
    togglePick,
} from '@chatic/feature-pairing';
import type { PairingApproveTarget, PairingCheckView } from '@chatic/http';
import { RELAY_CLOUD_ID, runtime } from '@chatic/runtime-react';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { Button, Checkbox, CloudAvatar, TextLink } from '@chatic/design-system-components-mobile';
import { BottomSheet, ListRow, ModalTopBar } from '@chatic/design-system-patterns-mobile';

import { canGoBackInApp } from '../../../navigation';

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
import { PermissionNotice, usePermissionGate } from '../../permissions';
import { QrScannerSheet } from '../components/QrScannerSheet';
import { useNow, usePairingApproval } from '../hooks';
import { canScanLive, type LiveQrOpenFailure } from '../lib/liveQrScanner';
import { deviceKindKey } from '../../../utils/deviceKind';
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
    ).map(cloud => {
        const known = cloudName(cloud.id);
        return { ...cloud, name: known && known !== cloud.id ? known : cloud.name || known };
    });
    return { clouds, ready: hasCloudCatalog && hasReadInvitedClouds && !joinedLoading, joinedFailed: joined.isError };
};

const PairingApproveScreen = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigateWithTransition();
    const onDecided = useCallback(
        (decision: PairingDecision) => {
            toast({ title: t(decision === 'approved' ? 'pairing.approve.approved' : 'pairing.approve.denied') });
            if (canGoBackInApp()) navigate(-1);
            else navigate(ROUTES.mypage.root, { replace: true });
        },
        [t, toast, navigate]
    );
    const { code, setCode, state, error, refusedIds, approve, deny, retry } = usePairingApproval({ onDecided });
    const { clouds, ready: cloudsReady, joinedFailed } = useApprovableClouds();
    const { selectedCloudId } = runtime.session.useSessionSelection();
    const [scanNote, setScanNote] = useState<string | null>(null);
    const [scanning, setScanning] = useState(false);
    const [liveScan, setLiveScan] = useState(false);
    const camera = usePermissionGate('CAMERA');
    const inputRef = useRef<HTMLInputElement>(null);
    const cameraAlternative = { label: t('permissions.alternatives.enterCode'), run: () => inputRef.current?.focus() };

    const openScanner = () => {
        if (!inputRef.current) return;
        if (canScanLive()) setLiveScan(true);
        else void scanPhoto();
    };

    const scan = () => {
        setScanNote(null);
        void camera.start({ onReady: openScanner, alternative: cameraAlternative });
    };

    const onLiveCode = (scanned: string) => {
        setLiveScan(false);
        setCode(scanned);
    };

    const onLiveUnavailable = (reason: LiveQrOpenFailure) => {
        setLiveScan(false);
        if (reason !== 'denied') {
            void scanPhoto();
            return;
        }
        void camera.refused({ onReady: openScanner, alternative: cameraAlternative }).then(isExplained => {
            if (!isExplained) setScanNote(t('pairing.approve.scanBlocked'));
        });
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
        <p className="text-footnote text-destructive" role="alert" data-testid="pairing-approve-error">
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
                refusedIds={refusedIds}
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
                <p className="text-callout leading-[1.5] text-foreground">{t('pairing.approve.instruction')}</p>
                <input
                    ref={inputRef}
                    value={formatPairingCode(code, '-')}
                    onChange={event => setCode(event.target.value)}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="0000-0000"
                    aria-label={t('pairing.approve.codeLabel')}
                    data-testid="pairing-approve-input"
                    disabled={state.step === 'checking'}
                    className="w-full rounded-2xl border border-border bg-transparent px-4 py-4 text-center font-mono text-[28px] tracking-[0.12em] text-foreground"
                />
                {camera.isOff && <PermissionNotice kind="CAMERA" />}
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
                {scanNote && <p className="text-caption text-muted-foreground">{scanNote}</p>}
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
    refusedIds,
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
    refusedIds: string[];
    onApprove: (target: PairingApproveTarget) => void;
    onDeny: () => void;
    onClose: () => void;
}) => {
    const { t } = useTranslation();
    const [debugConfirmed, setDebugConfirmed] = useState(false);
    const [pickingCloud, setPickingCloud] = useState(false);
    const [picked, setPicked] = useState<string[]>([]);
    const isPhone = check.client.platform === 'ios' || check.client.platform === 'android';
    const isDebug = check.purpose === 'debug';
    const now = useNow(true);
    const remaining = check.expiredAt - now;
    const expired = remaining <= 0;
    const targets = accountTargets(clouds);
    const sent = clouds.slice(0, targets.length - 1);
    const left = clouds.length - sent.length;
    const counts = cloudCounts(sent);
    const blocked = busy || expired || (isDebug && !debugConfirmed);

    const refused = new Set(refusedIds);
    const choices = singleCloudChoices(clouds, activeCloudId);
    const usable = choosable(clouds, activeCloudId, refused);
    const chosen = picked.filter(id => !refused.has(id));
    const atLimit = chosen.length >= MAX_PAIRING_TARGETS;
    const button = pickButton(usable, chosen);

    const openPicker = () => {
        setPicked(initialPick(clouds, activeCloudId));
        setPickingCloud(true);
    };

    const pickLabel =
        button.kind === 'one'
            ? t('pairing.approve.pickSubmitOne', { cloud: button.cloud.name || button.cloud.id })
            : button.kind === 'many'
              ? t('pairing.approve.pickSubmitMany', { count: button.count })
              : t('pairing.approve.pickSubmitNone');

    return (
        <div className="flex h-full flex-col bg-background" data-testid="pairing-approve-confirm">
            <ModalTopBar onClose={onClose} closeLabel={t('common.close')} />
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pt-2 pb-4">
                <h1 className="px-2 text-display font-bold leading-[1.375] text-foreground">
                    {t('pairing.approve.question')}
                </h1>

                <div className="mt-1 flex items-center gap-3.5 rounded-2xl bg-muted p-4">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-foreground text-background">
                        {isPhone ? <Smartphone size={24} aria-hidden /> : <Monitor size={24} aria-hidden />}
                    </span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                        <span
                            className="truncate text-body font-bold text-foreground"
                            data-testid="pairing-approve-client"
                        >
                            {t(deviceKindKey({ ...check.client, purpose: check.purpose }))}
                        </span>
                        <span className="text-caption text-muted-foreground">{t('pairing.approve.justShown')}</span>
                        <span className="text-caption text-muted-foreground" data-testid="pairing-approve-remaining">
                            {expired
                                ? t('pairing.approve.errors.expired')
                                : t('pairing.approve.remaining', { time: formatRemaining(remaining) })}
                        </span>
                    </span>
                </div>

                <section className="flex flex-col gap-2" aria-labelledby="pairing-can-use">
                    <h2 id="pairing-can-use" className="px-1 text-caption font-normal text-muted-foreground">
                        {t('pairing.approve.canUse')}
                    </h2>
                    <ul
                        className="flex flex-col gap-2 rounded-2xl border border-border px-4 py-3.5 text-footnote leading-5 text-foreground"
                        data-testid="pairing-approve-scope"
                    >
                        <li className="flex gap-2">
                            <Check size={18} className="mt-px shrink-0 text-primary" aria-hidden />
                            {t('pairing.approve.home')}
                        </li>
                        {!cloudsReady && (
                            <li
                                className="flex gap-2 text-muted-foreground"
                                data-testid="pairing-approve-clouds-loading"
                            >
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
                        <p
                            className="px-1 text-caption text-muted-foreground"
                            data-testid="pairing-approve-clouds-left"
                        >
                            {t('pairing.approve.cloudsLeft', { count: left })}
                        </p>
                    )}
                    {cloudsReady && joinedFailed && (
                        <p
                            className="px-1 text-caption text-muted-foreground"
                            data-testid="pairing-approve-joined-failed"
                        >
                            {t('pairing.approve.joinedFailed')}
                        </p>
                    )}
                </section>

                {clouds.length > 0 && (
                    <div className="px-1">
                        <PairingInfoTip
                            label={t('pairing.approve.shared')}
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
                        <p className="text-footnote text-destructive">{t('pairing.approve.debugWarning')}</p>
                        <label className="flex items-center gap-2 text-footnote text-foreground">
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
                <p className="px-1 text-caption leading-[1.45] text-destructive">{t('pairing.approve.onlyYours')}</p>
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
                        onClick={openPicker}
                        disabled={blocked || !cloudsReady}
                        data-testid="pairing-approve-one-cloud"
                    >
                        {t('pairing.approve.oneCloud')}
                    </TextLink>
                )}
                <Button
                    variant="ghost"
                    fullWidth
                    onClick={onDeny}
                    disabled={busy || expired}
                    data-testid="pairing-approve-deny"
                >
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
                footer={
                    <div className="flex flex-col gap-2 px-4 pt-2 pb-4">
                        <Button
                            size="lg"
                            fullWidth
                            onClick={() => onApprove(approveTargetOf(pickedTargets(usable, chosen)))}
                            disabled={blocked || button.kind === 'none'}
                            loading={busy}
                            data-testid="pairing-approve-pick-submit"
                        >
                            {pickLabel}
                        </Button>
                        <SafeAreaBottomSpacer />
                    </div>
                }
            >
                <p aria-hidden className="px-5 pb-2 text-footnote leading-[1.5] text-muted-foreground">
                    {t('pairing.approve.pickBody')}
                </p>
                {refusedIds.length > 0 && (
                    <p
                        className="px-5 pb-2 text-footnote leading-[1.5] text-destructive"
                        role="alert"
                        data-testid="pairing-approve-pick-refused"
                    >
                        {t('pairing.approve.pickRefusedNote')}
                    </p>
                )}
                <div className="flex items-center justify-between px-5 pb-1">
                    <span className="text-caption text-muted-foreground" data-testid="pairing-approve-pick-count">
                        {t('pairing.approve.pickCount', { count: chosen.length, max: MAX_PAIRING_TARGETS })}
                    </span>
                    <TextLink
                        onClick={() => setPicked(toggleAllPicks(usable, chosen))}
                        disabled={busy || usable.length === 0}
                        data-testid="pairing-approve-pick-all"
                    >
                        {isEveryPicked(usable, chosen)
                            ? t('pairing.approve.pickClearAll')
                            : t('pairing.approve.pickSelectAll')}
                    </TextLink>
                </div>
                <ul className="pb-4" data-testid="pairing-approve-cloud-list">
                    {choices.map(cloud => {
                        const isRefused = refused.has(cloud.id);
                        const isChosen = chosen.includes(cloud.id);
                        return (
                            <li key={cloud.id}>
                                <ListRow
                                    role="checkbox"
                                    aria-checked={isChosen}
                                    leading={<CloudAvatar name={cloud.name || cloud.id} size="md" />}
                                    title={cloud.name || cloud.id}
                                    subtitle={
                                        isRefused
                                            ? t('pairing.approve.pickRefused')
                                            : cloud.kind === 'owned'
                                              ? t('pairing.done.owned')
                                              : t('pairing.done.joined')
                                    }
                                    trailing={<Checkbox checked={isChosen} interactive={false} />}
                                    onClick={() => setPicked(togglePick(chosen, cloud.id))}
                                    disabled={busy || isRefused || (atLimit && !isChosen)}
                                    data-testid={`pairing-target-${cloud.id}`}
                                />
                            </li>
                        );
                    })}
                </ul>
            </BottomSheet>
        </div>
    );
};
