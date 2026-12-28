import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { Text, TextField } from '@chatic/design-system-components-mobile';

import { pickImageErrorKey } from '../../utils/pickImageError';
import { PhotoField } from './PhotoField';

import type { AvatarChange } from '../../utils/prepareAvatar';
import type { StepFlowNotice, StepFlowStep } from './StepFlowDialog';
import type { ProfileSaveFailure } from './PlaceProfileForm';

const NAME_MAX = 20;

export interface PlaceProfileStepOptions {
    active: boolean;
    placeName: string;
    order: number;
    progress?: StepFlowStep['progress'];
    onSubmit: (value: { nick: string; avatar?: AvatarChange }) => Promise<void>;
    onSaved: () => void;
    onLater?: () => void;
}

export interface PlaceProfileStepState {
    step: StepFlowStep;
    busy: boolean;
    dirty: boolean;
    notice: StepFlowNotice | null;
}

export const usePlaceProfileStep = ({
    active,
    placeName,
    order,
    progress,
    onSubmit,
    onSaved,
    onLater,
}: PlaceProfileStepOptions): PlaceProfileStepState => {
    const { t } = useTranslation();
    const [wasActive, setWasActive] = useState(false);
    const [name, setName] = useState('');
    const [avatar, setAvatar] = useState<AvatarChange>();
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<StepFlowNotice | null>(null);

    if (wasActive !== active) {
        setWasActive(active);
        if (active) {
            setName('');
            setAvatar(undefined);
            setBusy(false);
            setNotice(null);
        }
    }

    const trimmed = name.trim();
    const isOverLimit = name.length > NAME_MAX;
    const canSubmit = trimmed.length >= 1 && !isOverLimit && !busy;

    const submit = async () => {
        if (!canSubmit) return;
        setBusy(true);
        setNotice(null);
        try {
            await onSubmit({ nick: trimmed, avatar });
            setBusy(false);
            onSaved();
        } catch (error) {
            logger.error('PROFILE', 'Failed to save place profile', { error });
            const overridden = (error as ProfileSaveFailure | null)?.userMessage;
            setNotice({ variant: 'error', message: overridden || t('placeProfileCreate.saveError') });
            setBusy(false);
        }
    };

    const step: StepFlowStep = {
        key: 'profile',
        order,
        progress,
        heading: t('placeProfileCreate.title', { place: placeName }),
        description: t('placeProfileCreate.subtitle'),
        primary: { label: t('placeProfileCreate.save'), onClick: () => void submit(), disabled: !canSubmit },
        secondary: onLater ? { label: t('stepFlow.later'), onClick: onLater } : undefined,
        body: (
            <>
                <PhotoField
                    change={avatar}
                    onChange={next => {
                        setAvatar(next);
                        setNotice(null);
                    }}
                    onError={error =>
                        setNotice({
                            variant: 'error',
                            message: t(pickImageErrorKey(error, 'placeProfileCreate.imageSizeError')),
                        })
                    }
                    selectLabel={t('placeProfileCreate.photoLabel')}
                    className="gap-4 px-[18px]"
                >
                    <div className="flex flex-col items-center gap-0.5">
                        <Text variant="label" className="text-label">
                            {t('placeProfileCreate.photoLabel')}
                        </Text>
                        <Text variant="caption" className="text-placeholder">
                            {t('placeProfileCreate.photoOptional')}
                        </Text>
                    </div>
                </PhotoField>
                <TextField
                    label={t('placeProfileCreate.nameLabel')}
                    required
                    value={name}
                    onChange={setName}
                    maxLength={NAME_MAX}
                    enforceMaxLength={false}
                    placeholder={t('placeProfileCreate.namePlaceholder')}
                    description={t('placeProfileCreate.nameHint')}
                    error={isOverLimit ? t('placeProfileCreate.nameHint') : undefined}
                />
            </>
        ),
    };

    return { step, busy, dirty: trimmed.length > 0 || avatar !== undefined, notice };
};
