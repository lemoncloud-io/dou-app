import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { Text, TextField } from '@chatic/design-system-components-mobile';

import { PhotoField } from '../../features/onboarding/components/PhotoField';

import type { StepFlowNotice, StepFlowStep } from '../../features/onboarding/components/StepFlowDialog';
import type { ProfileSaveFailure } from './PlaceProfileForm';

const NAME_MAX = 20;

export interface PlaceProfileStepOptions {
    active: boolean;
    placeName: string;
    order: number;
    progress?: StepFlowStep['progress'];
    onSubmit: (value: { nick: string; thumbnail?: string }) => Promise<void>;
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
    const [thumbnail, setThumbnail] = useState('');
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<StepFlowNotice | null>(null);

    if (wasActive !== active) {
        setWasActive(active);
        if (active) {
            setName('');
            setThumbnail('');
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
            await onSubmit({ nick: trimmed, thumbnail: thumbnail || undefined });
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
                    value={thumbnail}
                    onChange={next => {
                        setThumbnail(next);
                        setNotice(null);
                    }}
                    onError={() => setNotice({ variant: 'error', message: t('placeProfileCreate.imageSizeError') })}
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

    return { step, busy, dirty: trimmed.length > 0 || !!thumbnail, notice };
};
