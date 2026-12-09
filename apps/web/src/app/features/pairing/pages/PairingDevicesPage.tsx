import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import { runtime } from '@chatic/runtime-react';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { Button } from '@chatic/design-system-components-mobile';
import { ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';

import { useDevicePairingEnabled, useIsAccountGuest, usePairingCloudName } from '../../../hooks';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { pairingScopeLabel, type PairingScope } from '../../../utils/pairingScope';
import { ConfirmDialog } from '../../channels/components/ConfirmDialog';
import { useApprovedPairings, useMyDevices, useNow, useRevokePairing, useUnlinkDevice } from '../hooks';
import { currentDeviceFirst, deviceKindKey, relativeTime, signedInPairingRows } from '../lib/deviceRows';

const RELAY_SELECTION = 'default';

const wrapping = (parts: string[]) => (
    <span className="whitespace-normal text-[13px] leading-[1.4]">{parts.filter(Boolean).join(' · ')}</span>
);

export const PairingDevicesPage = () => {
    const enabled = useDevicePairingEnabled();
    const isGuest = useIsAccountGuest();
    if (!enabled || (isGuest && runtime.signIn.sessionScope !== 'device')) {
        return <Navigate to={ROUTES.mypage.root} replace />;
    }
    return <PairingDevicesScreen />;
};

type Pending = { kind: 'device'; id: string } | { kind: 'pairing'; id: string; scope: PairingScope } | null;

const PairingDevicesScreen = () => {
    const { t, i18n } = useTranslation();
    const navigate = useNavigateWithTransition();
    const isPaired = runtime.session.useIsPairedSession();
    const isGuest = useIsAccountGuest();
    const showPairings = runtime.signIn.approvesPairing && !isGuest && !isPaired;
    const { selectedCloudId } = runtime.session.useSessionSelection();
    const onCloud = !!selectedCloudId && selectedCloudId !== RELAY_SELECTION;
    const cloudName = usePairingCloudName();
    const now = useNow(true, 60_000);

    const devices = useMyDevices();
    const unlink = useUnlinkDevice();
    const pairings = useApprovedPairings(showPairings);
    const revoke = useRevokePairing();
    const deviceList = devices.data ? currentDeviceFirst(devices.data.list) : [];
    const pairingRows = pairings.data ? signedInPairingRows(pairings.data.list) : [];
    const [pending, setPending] = useState<Pending>(null);
    const { toast } = useToast();

    const ago = (ms?: number) => (ms ? relativeTime(ms, now, i18n.language) : '');
    const loading = devices.isPending || (showPairings && pairings.isPending);
    const failed = devices.isError || (showPairings && pairings.isError);
    const empty = !loading && !failed && deviceList.length === 0 && pairingRows.length === 0;

    const confirm = async () => {
        if (!pending) return;
        try {
            if (pending.kind === 'device') await unlink.mutateAsync(pending.id);
            else await revoke.mutateAsync(pending.id);
        } catch {
            toast({ title: t('pairing.devices.signOutFailed'), variant: 'destructive' });
        } finally {
            setPending(null);
        }
    };

    const confirmBody = (): string => {
        if (!pending) return '';
        if (pending.kind === 'device') {
            return onCloud
                ? `${t('pairing.devices.signOutBody')} ${t('pairing.devices.cloudDeviceNote')}`
                : t('pairing.devices.signOutBody');
        }
        if (pending.scope.kind === 'cloud') return t('pairing.devices.signOutCloudBody');
        if (pending.scope.kind === 'allClouds') return t('pairing.devices.signOutAllCloudsBody');
        return t('pairing.devices.signOutBody');
    };

    const signOutButton = (onClick: () => void, testId: string) => (
        <Button variant="outline" size="sm" onClick={onClick} data-testid={testId}>
            {t('pairing.devices.signOut')}
        </Button>
    );

    return (
        <div className="flex h-full flex-col bg-background">
            <PageHeader title={t('pairing.devices.title')} onBack={() => navigate(-1)} />
            <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 pt-5 pb-10" data-testid="pairing-devices">
                <p className="px-1 text-[15px] leading-[1.5] text-foreground">
                    <Trans
                        i18nKey={onCloud ? 'pairing.devices.cloudIntro' : 'pairing.devices.intro'}
                        components={{ b: <b /> }}
                    />
                </p>

                {loading && <Loader2 className="mx-auto animate-spin" size={22} aria-hidden />}
                {failed && (
                    <div className="flex flex-col items-start gap-2 px-1" data-testid="pairing-devices-error">
                        <p className="text-[14px] text-foreground">{t('pairing.devices.loadFailed')}</p>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                                if (devices.isError) void devices.refetch();
                                if (showPairings && pairings.isError) void pairings.refetch();
                            }}
                        >
                            {t('pairing.code.retry')}
                        </Button>
                    </div>
                )}
                {empty && (
                    <p className="px-1 text-[14px] text-description" data-testid="pairing-devices-empty">
                        {t('pairing.devices.noDevices')}
                    </p>
                )}

                {(deviceList.length > 0 || pairingRows.length > 0) && (
                    <MenuCard>
                        <ul>
                            {deviceList.map(device => (
                                <li key={device.id} data-testid={`device-row-${device.id}`}>
                                    <ListRow
                                        title={
                                            runtime.session.deviceDisplayName(device) ||
                                            t('pairing.devices.kind.unknown')
                                        }
                                        subtitle={wrapping([
                                            t(deviceKindKey(device.kind)),
                                            device.presence === 'green'
                                                ? t('pairing.devices.online')
                                                : ago(device.lastActiveAt),
                                        ])}
                                        trailing={
                                            device.current ? (
                                                <span className="text-[13px] font-medium text-main-accent">
                                                    {t('pairing.devices.thisDevice')}
                                                </span>
                                            ) : (
                                                signOutButton(
                                                    () => setPending({ kind: 'device', id: device.id }),
                                                    `device-unlink-${device.id}`
                                                )
                                            )
                                        }
                                    />
                                </li>
                            ))}
                            {pairingRows.map(row => (
                                <li key={row.pairingId} data-testid={`pairing-row-${row.pairingId}`}>
                                    <ListRow
                                        title={
                                            row.purpose === 'debug'
                                                ? `${row.client.name || t('pairing.approve.unknownClient')} · ${t('pairing.devices.kind.cli')}`
                                                : row.client.name || t('pairing.approve.unknownClient')
                                        }
                                        subtitle={wrapping([
                                            row.waiting ? t('pairing.devices.waiting') : t('pairing.devices.viaQr'),
                                            pairingScopeLabel(row.scope, t, cloudName),
                                            ago(row.since),
                                        ])}
                                        trailing={signOutButton(
                                            () => setPending({ kind: 'pairing', id: row.pairingId, scope: row.scope }),
                                            `pairing-revoke-${row.pairingId}`
                                        )}
                                    />
                                </li>
                            ))}
                        </ul>
                    </MenuCard>
                )}
                {!empty && !loading && (
                    <p className="px-1 text-[13px] leading-[1.45] text-description">{t('pairing.devices.footer')}</p>
                )}
                <SafeAreaBottomSpacer />
            </div>

            <ConfirmDialog
                open={!!pending}
                onOpenChange={open => !open && setPending(null)}
                title={t('pairing.devices.confirmTitle')}
                description={confirmBody()}
                confirmLabel={t('pairing.devices.signOut')}
                onConfirm={() => void confirm()}
                isPending={unlink.isPending || revoke.isPending}
                closeOnConfirm={false}
            />
        </div>
    );
};
