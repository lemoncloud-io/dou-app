import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { useGuestCloudSaveEnabled, useSignedInAccountId } from '../../../hooks/useCloudAccess';
import { useGuestCloudSave } from '../hooks/useGuestCloudSave';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';
import { LinkCloudsScreen } from '../../auth/components/LinkCloudsScreen';

const GuestCloudSaveRunnerBody = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const accountId = useSignedInAccountId();
    const { enabled, candidates, save, joinedFetched } = useGuestCloudSave();
    const pendingSave = useGuestCloudStore(state => state.pendingSave);
    const setPendingSave = useGuestCloudStore(state => state.setPendingSave);
    const markCardFailed = useGuestCloudStore(state => state.markCardFailed);
    const dismissCard = useGuestCloudStore(state => state.dismissCard);
    const sheetOpen = useGuestCloudStore(state => state.sheetOpen);
    const setSheetOpen = useGuestCloudStore(state => state.setSheetOpen);
    const sheetHeld = useGuestCloudStore(state => state.sheetHeld);
    const signedInBefore = useRef(accountId);
    const armed = useRef(false);
    const [openedBySignIn, setOpenedBySignIn] = useState(false);

    // ratchet-allow useEffect -- reacts once to a sign-in finishing anywhere in the app
    useEffect(() => {
        if (accountId && !signedInBefore.current) armed.current = true;
        signedInBefore.current = accountId;
        if (!enabled || !accountId || !joinedFetched || !armed.current) return;
        armed.current = false;
        void (async () => {
            const target = pendingSave;
            if (target) {
                setPendingSave(null);
                const [result] = await save([target.cloudId]);
                if (result?.outcome === 'saved') {
                    toast({ title: t('guestCloud.autoSave.saved') });
                    if (target.channelId) dismissCard(target.channelId);
                } else if (target.channelId && result && result.outcome !== 'hidden') {
                    markCardFailed(target.channelId, result.outcome === 'conflict' ? 'conflict' : 'retry');
                }
            }
            const others = candidates.filter(c => c.id !== target?.cloudId);
            if (others.length > 0) {
                setOpenedBySignIn(true);
                setSheetOpen(true);
            }
        })();
    }, [accountId, enabled, joinedFetched]);

    if (!enabled || !accountId || !sheetOpen || sheetHeld || candidates.length === 0) return null;
    return (
        <LinkCloudsScreen
            candidates={candidates}
            save={save}
            justSignedIn={openedBySignIn}
            onClose={() => {
                setOpenedBySignIn(false);
                setSheetOpen(false);
            }}
        />
    );
};

export const GuestCloudSaveRunner = () => (useGuestCloudSaveEnabled() ? <GuestCloudSaveRunnerBody /> : null);
