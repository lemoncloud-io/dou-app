import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@chatic/design-system-components-mobile';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { useSignedInAccountId } from '../../../../hooks/useCloudAccess';
import { GuestCloudLoginSheet } from '../../../invite/components/GuestCloudLoginSheet';
import { useGuestCloudSave } from '../../../invite/hooks/useGuestCloudSave';
import { useGuestCloudStore } from '../../../invite/stores/useGuestCloudStore';
import { useRefusedMoveStore } from './useRefusedMoveStore';

const NOTICE: Partial<Record<string, { key: string; variant?: 'destructive' }>> = {
    saved: { key: 'guestCloud.list.moved' },
    conflict: { key: 'guestCloud.list.moveBlocked' },
    hidden: { key: 'guestCloud.list.moveUnavailable' },
    retry: { key: 'guestCloud.list.moveFailed', variant: 'destructive' },
};

interface MoveCloudButtonProps {
    cloudId: string;
    cloudName?: string;
}

export const MoveCloudButton = ({ cloudId, cloudName }: MoveCloudButtonProps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const accountId = useSignedInAccountId();
    const { enabled, save, candidates, joinedFetched } = useGuestCloudSave();
    const setSheetOpen = useGuestCloudStore(state => state.setSheetOpen);
    const markRefused = useRefusedMoveStore(state => state.markRefused);
    const [moving, setMoving] = useState(false);
    const [signInOpen, setSignInOpen] = useState(false);

    if (!enabled) return null;

    const moveNow = async (account: string) => {
        setMoving(true);
        try {
            const [result] = await save([cloudId]);
            if (result?.outcome === 'conflict') markRefused(account, cloudId);
            const notice = result ? NOTICE[result.outcome] : undefined;
            if (notice) toast({ title: t(notice.key), variant: notice.variant });
            if (candidates.some(c => c.id !== cloudId)) setSheetOpen(true);
        } catch {
            toast({ title: t('guestCloud.list.moveFailed'), variant: 'destructive' });
        } finally {
            setMoving(false);
        }
    };

    return (
        <>
            <Button
                variant="outline"
                tone="black"
                size="sm"
                loading={moving}
                disabled={!!accountId && !joinedFetched}
                data-testid={`cloud-move-${cloudId}`}
                onClick={() => (accountId ? void moveNow(accountId) : setSignInOpen(true))}
                className="shrink-0 whitespace-nowrap"
            >
                {t('guestCloud.list.move')}
            </Button>
            {signInOpen && (
                <GuestCloudLoginSheet cloudId={cloudId} cloudName={cloudName} onClose={() => setSignInOpen(false)} />
            )}
        </>
    );
};
