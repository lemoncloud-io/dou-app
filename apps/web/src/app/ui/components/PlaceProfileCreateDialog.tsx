import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { StepFlowDialog, type StepFlowStep } from '../../features/onboarding/components/StepFlowDialog';
import { usePlaceProfileStep } from './PlaceProfileStep';

import type { PlaceProfileExitCopy } from './PlaceProfileForm';

interface PlaceProfileCreateDialogProps {
    open: boolean;
    placeName: string;
    onDone: () => void;
    onExit: () => void;
    exit?: PlaceProfileExitCopy;
    dismissible?: boolean;
    onSubmit: (value: { nick: string; thumbnail?: string }) => Promise<void>;
}

export const PlaceProfileCreateDialog = ({
    open,
    placeName,
    onDone,
    onExit,
    exit,
    dismissible = true,
    onSubmit,
}: PlaceProfileCreateDialogProps) => {
    const { t } = useTranslation();
    const [saved, setSaved] = useState(false);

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
        onSaved: () => setSaved(true),
        onLater: dismissible ? onExit : undefined,
    });

    const doneStep: StepFlowStep = {
        key: 'done',
        order: 2,
        heading: t('placeProfileCreate.doneTitle'),
        description: t('placeProfileCreate.doneSubtitle', { place: placeName }),
        primary: { label: t('placeProfileCreate.enter'), onClick: onDone },
    };

    return (
        <StepFlowDialog
            open={open}
            title={t('placeProfileCreate.title', { place: placeName })}
            step={saved ? doneStep : profile.step}
            busy={profile.busy}
            dirty={!saved && profile.dirty}
            closable={saved || dismissible}
            exit={exit}
            notice={saved ? null : profile.notice}
            closeLabel={t('placeProfileCreate.close')}
            onExit={saved ? onDone : onExit}
        />
    );
};
