import { useTranslation } from 'react-i18next';

import type { runtime } from '@chatic/runtime-react';

import { deviceKindKey } from '../../../utils/deviceKind';
import { pairingScope, pairingScopeLabel } from '../../../utils/pairingScope';
import { ConfirmDialog } from '../../channels/components/ConfirmDialog';
import { usePairingCloudName } from '../../../hooks';

interface PairingLogoutDialogProps {
    logout: runtime.session.PairingAwareLogout;
    action: 'logout' | 'withdraw';
}

export const PairingLogoutDialog = ({ logout, action }: PairingLogoutDialogProps) => {
    const { t } = useTranslation();
    const cloudName = usePairingCloudName();
    const rows = logout.pending ?? [];
    const scopes = rows.map(row => pairingScope(row));
    const lines = rows.map((row, index) =>
        [
            t(deviceKindKey({ ...row.client, purpose: row.purpose })),
            pairingScopeLabel(scopes[index], t, cloudName),
        ].join(' · ')
    );
    const cloudNote = scopes.some(scope => scope.kind !== 'account') ? t('pairing.logout.cloudNote') : null;

    return (
        <ConfirmDialog
            open={!!logout.pending}
            onOpenChange={open => !open && logout.cancel()}
            title={t(action === 'withdraw' ? 'pairing.logout.withdrawTitle' : 'pairing.logout.title', {
                count: rows.length,
            })}
            description={[...lines, cloudNote].filter(Boolean).join('\n')}
            confirmLabel={t(action === 'withdraw' ? 'pairing.logout.withdrawConfirm' : 'pairing.logout.confirm')}
            onConfirm={() => void logout.confirm()}
            isPending={logout.busy}
            closeOnConfirm={false}
            variant="warning"
        />
    );
};
