import { useQuery } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';
import { AlertDialog } from '@chatic/design-system-patterns-mobile';
import { IconAlert, IconCheck } from '@chatic/design-system-assets/icons';

import { ConfirmDialog } from '../../channels/components/ConfirmDialog';
import { useIsAccountGuest } from '../../../hooks';
import { pairingsKeys } from '../../../hooks/queryKeys';
import { useDevicePairingEnabled } from '../../../hooks/useDevicePairingEnabled';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { useDeviceOnlyCloudCount } from '../../invite/hooks/useJoinedCloudRows';

interface LogoutDialogProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    description?: string;
}

export const LogoutDialog = ({ isOpen, onClose, onConfirm, description }: LogoutDialogProps) => {
    const { t } = useTranslation();

    return (
        <ConfirmDialog
            open={isOpen}
            onOpenChange={open => !open && onClose()}
            title={t('mypage.logoutDialog.title')}
            description={description}
            confirmLabel={t('mypage.logoutDialog.confirm')}
            onConfirm={onConfirm}
            variant="warning"
        />
    );
};

export interface LogoutSummary {
    pairedSession: boolean;
    deviceOnlyCount: number;
    pairedDeviceCount: number;
    cloudApproval?: boolean;
}

export const logoutSummaryLines = ({
    pairedSession,
    deviceOnlyCount,
    pairedDeviceCount,
    cloudApproval = false,
}: LogoutSummary) => {
    if (pairedSession) return [{ tone: 'keep' as const, key: 'onlyThisDevice' }];
    return [
        { tone: 'keep' as const, key: 'keepsAccount' },
        ...(deviceOnlyCount > 0 ? [{ tone: 'keep' as const, key: 'keepsDeviceOnly', count: deviceOnlyCount }] : []),
        ...(pairedDeviceCount > 0 ? [{ tone: 'warn' as const, key: 'pairedDevices', count: pairedDeviceCount }] : []),
        ...(pairedDeviceCount > 0 && cloudApproval ? [{ tone: 'warn' as const, key: 'cloudNote' }] : []),
    ];
};

type PairingRow = { pairingId: string; status: string; client?: { name?: string }; target?: { type?: string } };

export const approvedPairingSummary = (list: readonly PairingRow[]) => {
    const rows = list.filter(item => item.status === 'approved');
    const devices = new Set(rows.map(row => row.client?.name || row.pairingId));
    return {
        ids: rows.map(row => row.pairingId),
        deviceCount: devices.size,
        cloudApproval: rows.some(row => row.target?.type === 'cloud'),
    };
};

const NONE = { ids: [] as string[], deviceCount: 0, cloudApproval: false };

const useApprovedPairingsOnLogout = (open: boolean) => {
    const pairingEnabled = useDevicePairingEnabled();
    const isGuest = useIsAccountGuest();
    const pairedSession = runtime.session.useIsPairedSession();
    const { pairing } = runtime.data.useRuntimeRepositories();
    const eligible = pairingEnabled && runtime.signIn.approvesPairing && !isGuest && !pairedSession;
    const query = useQuery({
        queryKey: pairingsKeys.lists(),
        queryFn: () => pairing.listPairings(),
        enabled: open && eligible,
        staleTime: 0,
        select: result => approvedPairingSummary(result.list as PairingRow[]),
    });
    const summary = eligible && query.isSuccess ? query.data : NONE;
    return {
        pairedSession,
        summary,
        loading: eligible && query.isPending,
        revokeShown: async () => {
            const results = await Promise.allSettled(summary.ids.map(id => pairing.revokePairing(id)));
            const failed = results.filter(result => result.status === 'rejected').length;
            if (failed > 0) {
                logger.warn('auth.logout_revoke_failed', '[AccountLogoutDialog] revoke failed on logout', { failed });
            }
        },
    };
};

interface AccountLogoutDialogProps {
    open: boolean;
    onClose: () => void;
}

export const AccountLogoutDialog = ({ open, onClose }: AccountLogoutDialogProps) => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const deviceOnlyCount = useDeviceOnlyCloudCount();
    const { pairedSession, summary, loading, revokeShown } = useApprovedPairingsOnLogout(open);
    const [confirming, setConfirming] = useState(false);
    const confirmingRef = useRef(false);
    const heldOpenRef = useRef(false);

    const openChange = (value: boolean) => {
        if (value || confirmingRef.current) return;
        if (heldOpenRef.current) {
            heldOpenRef.current = false;
            return;
        }
        onClose();
    };
    const lines = logoutSummaryLines({
        pairedSession,
        deviceOnlyCount,
        pairedDeviceCount: summary.deviceCount,
        cloudApproval: summary.cloudApproval,
    });

    const confirm = async () => {
        if (confirmingRef.current) return;
        if (loading) {
            heldOpenRef.current = true;
            return;
        }
        confirmingRef.current = true;
        setConfirming(true);
        try {
            await revokeShown();
        } finally {
            onClose();
            navigate(ROUTES.auth.logout);
        }
    };

    const description: ReactNode = (
        <span className="flex flex-col gap-2.5 text-left text-[14px] leading-[21px] text-foreground">
            {lines.map(line => (
                <span key={line.key} className="flex gap-2.5" data-testid={`logout-line-${line.key}`}>
                    {line.tone === 'keep' ? (
                        <IconCheck size={18} strokeWidth={2.4} className="mt-0.5 shrink-0 text-main-accent" />
                    ) : (
                        <IconAlert size={18} className="mt-0.5 shrink-0 text-[hsl(var(--warning,38_92%_50%))]" />
                    )}
                    <span>{t(`mypage.accountScreens.logout.${line.key}`, { count: line.count })}</span>
                </span>
            ))}
        </span>
    );

    return (
        <AlertDialog
            open={open}
            onOpenChange={openChange}
            title={t('mypage.accountScreens.logout.title')}
            description={description}
            cancelLabel={confirming ? undefined : t('common.cancel')}
            confirmLabel={t(loading || confirming ? 'common.loading' : 'mypage.logoutDialog.confirm')}
            onConfirm={() => void confirm()}
            onCancel={() => (heldOpenRef.current = false)}
        />
    );
};
