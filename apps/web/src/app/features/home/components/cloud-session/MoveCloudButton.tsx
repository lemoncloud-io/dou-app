import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@chatic/design-system-components-mobile';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { useSignedInAccountId } from '../../../../hooks/useCloudAccess';
import { GuestCloudLoginSheet } from '../../../invite/components/GuestCloudLoginSheet';
import { useGuestCloudSave } from '../../../invite/hooks/useGuestCloudSave';
import { useGuestCloudStore } from '../../../invite/stores/useGuestCloudStore';
import { moveFailureReasonOf, useMoveFailureStore } from './useMoveFailureStore';
import { useRefusedMoveStore } from './useRefusedMoveStore';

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
    const failure = useMoveFailureStore(state => state.failures[cloudId]);
    const setFailure = useMoveFailureStore(state => state.setFailure);
    const clearFailure = useMoveFailureStore(state => state.clearFailure);
    const [moving, setMoving] = useState(false);
    const [signInOpen, setSignInOpen] = useState(false);

    if (!enabled) return null;

    const moveNow = async (account: string) => {
        setMoving(true);
        try {
            const [result] = await save([cloudId]);
            if (result?.outcome === 'conflict') markRefused(account, cloudId);
            const reason = result ? moveFailureReasonOf(result) : undefined;
            if (reason) {
                setFailure(cloudId, reason);
                if (reason === 'anotherAccount') toast({ title: t(`guestCloud.list.failure.${reason}`) });
            } else {
                clearFailure(cloudId);
                if (result?.outcome === 'saved') toast({ title: t('guestCloud.list.moved') });
            }
            if (candidates.some(c => c.id !== cloudId)) setSheetOpen(true);
        } catch {
            setFailure(cloudId, 'network');
        } finally {
            setMoving(false);
        }
    };

    return (
        <>
            <Button
                variant="outline"
                size="sm"
                loading={moving}
                disabled={!!accountId && !joinedFetched}
                data-testid={`cloud-move-${cloudId}`}
                onClick={() => (accountId ? void moveNow(accountId) : setSignInOpen(true))}
                className="shrink-0 whitespace-nowrap"
            >
                {t(failure === 'network' ? 'guestCloud.list.retry' : 'guestCloud.list.move')}
            </Button>
            {signInOpen && (
                <GuestCloudLoginSheet cloudId={cloudId} cloudName={cloudName} onClose={() => setSignInOpen(false)} />
            )}
        </>
    );
};
