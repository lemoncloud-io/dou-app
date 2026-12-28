import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { StepFlowDialog, type StepFlowStep } from './StepFlowDialog';
import { usePlaceProfileStep } from './PlaceProfileStep';

import type { AvatarChange } from '../../utils/prepareAvatar';
import type { PlaceProfileExitCopy } from './PlaceProfileForm';

export interface PlaceProfileEntry {
    request: () => Promise<boolean>;
    failedMessage: string;
}

const AUTO_ENTER_MS = 1300;

interface PlaceProfileCreateDialogProps {
    open: boolean;
    placeName: string;
    onDone: () => void;
    onExit: () => void;
    exit?: PlaceProfileExitCopy;
    dismissible?: boolean;
    onSubmit: (value: { nick: string; avatar?: AvatarChange }) => Promise<void>;
    entry?: PlaceProfileEntry;
}

export const PlaceProfileCreateDialog = ({
    open,
    placeName,
    onDone,
    onExit,
    exit,
    dismissible = true,
    onSubmit,
    entry,
}: PlaceProfileCreateDialogProps) => {
    const { t } = useTranslation();
    const [saved, setSaved] = useState(false);
    const [entering, setEntering] = useState(false);
    const [entryFailed, setEntryFailed] = useState(false);

    const latest = useRef({ entry, onDone });
    latest.current = { entry, onDone };
    const entryRef = useRef({ live: true, sending: false, accepted: false, due: false, entered: false });

    // ratchet-allow useEffect -- a timer or a reply that lands after this dialog is gone must not enter the room
    useEffect(() => {
        const state = entryRef.current;
        state.live = true;
        return () => {
            state.live = false;
        };
    }, []);

    const enterWhenReady = () => {
        const state = entryRef.current;
        if (!state.live || !state.accepted || !state.due || state.entered) return;
        state.entered = true;
        latest.current.onDone();
    };

    const sendEntry = async () => {
        const state = entryRef.current;
        if (state.sending || state.accepted) return;
        state.sending = true;
        setEntryFailed(false);
        const accepted = await (latest.current.entry?.request() ?? Promise.resolve(true)).catch(() => false);
        state.sending = false;
        if (!state.live) return;
        state.accepted = accepted;
        if (accepted) return enterWhenReady();
        setEntering(false);
        setEntryFailed(true);
    };

    const startEntry = () => {
        setSaved(true);
        if (!entry) return;
        window.setTimeout(() => {
            const state = entryRef.current;
            state.due = true;
            if (state.live && state.sending) setEntering(true);
            enterWhenReady();
        }, AUTO_ENTER_MS);
        void sendEntry();
    };

    const enterNow = () => {
        if (!entry) return onDone();
        entryRef.current.due = true;
        if (entryRef.current.accepted) return enterWhenReady();
        setEntering(true);
        void sendEntry();
    };

    const [wasOpen, setWasOpen] = useState(open);

    if (wasOpen !== open) {
        setWasOpen(open);
        if (open) setSaved(false);
    }

    const profile = usePlaceProfileStep({
        active: open,
        placeName,
        order: 1,
        onSubmit,
        onSaved: startEntry,
        onLater: dismissible ? onExit : undefined,
    });

    const doneStep: StepFlowStep = {
        key: 'done',
        order: 2,
        heading: t('placeProfileCreate.doneTitle'),
        description: t('placeProfileCreate.doneSubtitle', { place: placeName }),
        primary: { label: t('placeProfileCreate.enter'), onClick: enterNow },
    };

    const entryNotice = entry && entryFailed ? { variant: 'error' as const, message: entry.failedMessage } : null;

    return (
        <StepFlowDialog
            open={open}
            title={t('placeProfileCreate.title', { place: placeName })}
            step={saved ? doneStep : profile.step}
            busy={profile.busy || entering}
            dirty={!saved && profile.dirty}
            closable={saved || dismissible}
            exit={exit}
            notice={saved ? entryNotice : profile.notice}
            closeLabel={t('placeProfileCreate.close')}
            onExit={saved && !entryFailed ? enterNow : onExit}
        />
    );
};
