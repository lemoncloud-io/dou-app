import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { useGuestCloudSaveEnabled, useSignedInAccountId } from '../../../hooks/useCloudAccess';
import { useGuestCloudSave } from '../hooks/useGuestCloudSave';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';
import { GuestCloudSaveSheet } from './GuestCloudSaveSheet';

const GuestCloudSaveRunnerBody = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const accountId = useSignedInAccountId();
    const { enabled, candidates, save, joinedFetched } = useGuestCloudSave();
    const pendingSave = useGuestCloudStore(state => state.pendingSave);
    const setPendingSave = useGuestCloudStore(state => state.setPendingSave);
    const forgetJoin = useGuestCloudStore(state => state.forgetJoin);
    const sheetOpen = useGuestCloudStore(state => state.sheetOpen);
    const setSheetOpen = useGuestCloudStore(state => state.setSheetOpen);
    const sheetHeld = useGuestCloudStore(state => state.sheetHeld);
    const signedInBefore = useRef(accountId);
    const armed = useRef(false);
    const [handled, setHandled] = useState<string | null>(null);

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
                const moving = target.via === 'move';
                if (result?.outcome === 'saved') {
                    forgetJoin(target.cloudId);
                    toast({ title: t(moving ? 'guestCloud.move.linked' : 'guestCloud.autoSave.saved') });
                } else if (moving) {
                    toast({ title: t('guestCloud.move.failed'), variant: 'destructive' });
                }
            }
            const others = candidates.filter(c => c.id !== target?.cloudId);
            setHandled(target?.cloudId ?? null);
            if (others.length > 0) setSheetOpen(true);
        })();
    }, [accountId, enabled, joinedFetched]);

    const shown = candidates.filter(c => c.id !== handled);
    if (!enabled || !accountId || !sheetOpen || sheetHeld || shown.length === 0) return null;
    return (
        <GuestCloudSaveSheet
            candidates={shown}
            save={save}
            onClose={() => {
                setHandled(null);
                setSheetOpen(false);
            }}
        />
    );
};

export const GuestCloudSaveRunner = () => (useGuestCloudSaveEnabled() ? <GuestCloudSaveRunnerBody /> : null);
