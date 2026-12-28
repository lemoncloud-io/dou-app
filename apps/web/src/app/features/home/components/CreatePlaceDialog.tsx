import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';
import { Text, TextField, Textarea } from '@chatic/design-system-components-mobile';

import { pickImageErrorKey } from '../../../utils/pickImageError';
import { useSiteSwitch } from '../../../runtime/useSiteSwitch';
import { useSetMyPlaceProfile } from '../../../hooks';
import type { AvatarChange } from '../../../utils/prepareAvatar';
import { usePlaceProfileStep } from '../../../ui/components/PlaceProfileStep';
import { PhotoField } from '../../../ui/components/PhotoField';
import { StepFlowDialog, type StepFlowNotice, type StepFlowStep } from '../../../ui/components/StepFlowDialog';
import { CreateChannelDialog } from './CreateChannelDialog';

const NAME_MAX = 20;
const DESC_MAX = 100;
const DESC_BOX_HEIGHT = 116;
const INPUT_STEPS = 3;

type Stage = 'name' | 'detail' | 'profile' | 'done' | 'room';

interface CreatePlaceDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export const CreatePlaceDialog = ({ open, onOpenChange }: CreatePlaceDialogProps) => {
    const { t } = useTranslation();
    const { place: placeRepository } = runtime.data.useRuntimeRepositories();
    const { switchSite } = useSiteSwitch();
    const setMyPlaceProfile = useSetMyPlaceProfile();

    const [stage, setStage] = useState<Stage>('name');
    const [name, setName] = useState('');
    const [avatar, setAvatar] = useState<AvatarChange>();
    const [desc, setDesc] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [notice, setNotice] = useState<StepFlowNotice | null>(null);
    const [unswitchedPlace, setUnswitchedPlace] = useState<{ id: string; name: string } | null>(null);
    const [placeName, setPlaceName] = useState('');

    useEffect(() => {
        if (open) {
            setStage('name');
            setName('');
            setAvatar(undefined);
            setDesc('');
            setSubmitting(false);
            setNotice(null);
            setUnswitchedPlace(null);
            setPlaceName('');
        }
    }, [open]);

    const close = () => onOpenChange(false);

    const trimmed = name.trim();
    const isOverLimit = name.length > NAME_MAX;
    const isValidName = trimmed.length >= 1 && !isOverLimit;

    const createAndEnter = async () => {
        if (!isValidName || submitting) return;
        setSubmitting(true);
        setNotice(null);
        try {
            let place = unswitchedPlace;
            if (!place) {
                const trimmedDesc = desc.trim();
                const created = await placeRepository.createPlace({
                    name: trimmed,
                    desc: trimmedDesc || undefined,
                    ...(await runtime.avatar.selectedCloudAvatar(avatar)),
                });
                place = { id: created.id, name: created.name || trimmed };
                setUnswitchedPlace(place);
            }
            await switchSite(place.id);
            setUnswitchedPlace(null);
            setPlaceName(place.name);
            setSubmitting(false);
            setStage('profile');
        } catch (error) {
            logger.error('PLACE', 'Failed to create place', { error });
            setNotice({ variant: 'error', message: t('createPlace.saveError') });
            setSubmitting(false);
        }
    };

    const profile = usePlaceProfileStep({
        active: open && stage === 'profile',
        placeName,
        order: 3,
        progress: { index: 3, total: INPUT_STEPS },
        onSubmit: setMyPlaceProfile,
        onSaved: () => setStage('done'),
        onLater: () => setStage('done'),
    });

    const nameStep: StepFlowStep = {
        key: 'name',
        order: 1,
        progress: { index: 1, total: INPUT_STEPS },
        heading: t('createPlace.nameTitle'),
        description: t('createPlace.subtitle'),
        primary: { label: t('stepFlow.next'), onClick: () => setStage('detail'), disabled: !isValidName },
        body: (
            <TextField
                label={t('createPlace.nameLabel')}
                required
                value={name}
                onChange={setName}
                maxLength={NAME_MAX}
                enforceMaxLength={false}
                placeholder={t('createPlace.namePlaceholder')}
                description={t('createPlace.nameHint')}
                error={isOverLimit ? t('createPlace.nameHint') : undefined}
            />
        ),
    };

    const detailStep: StepFlowStep = {
        key: 'detail',
        order: 2,
        progress: { index: 2, total: INPUT_STEPS },
        heading: t('createPlace.detailTitle'),
        description: t('createPlace.detailSubtitle'),
        onBack: unswitchedPlace
            ? undefined
            : () => {
                  setNotice(null);
                  setStage('name');
              },
        primary: { label: t('createPlace.submit'), onClick: () => void createAndEnter(), disabled: !isValidName },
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
                            message: t(pickImageErrorKey(error, 'createPlace.imageSizeError')),
                        })
                    }
                    glyph="place"
                    readOnly={!!unswitchedPlace}
                    selectLabel={t('createPlace.photoLabel')}
                    className="gap-4 px-[18px]"
                >
                    <div className="flex flex-col items-center gap-0.5">
                        <Text variant="label" className="text-label">
                            {t('createPlace.photoLabel')}
                        </Text>
                        <Text variant="caption" className="text-placeholder">
                            {t('createPlace.photoOptional')}
                        </Text>
                    </div>
                </PhotoField>
                <Textarea
                    label={t('createPlace.descLabel')}
                    value={desc}
                    onChange={value => setDesc(value.slice(0, DESC_MAX))}
                    disabled={!!unswitchedPlace}
                    maxLength={DESC_MAX}
                    placeholder={t('placeEdit.descPlaceholder')}
                    description={t('placeEdit.descDescription')}
                    height={DESC_BOX_HEIGHT}
                />
            </>
        ),
    };

    const doneStep: StepFlowStep = {
        key: 'done',
        order: 4,
        heading: t('createPlace.doneTitle', { place: placeName }),
        description: t('createPlace.doneSubtitle'),
        primary: { label: t('createPlace.firstRoom'), onClick: () => setStage('room') },
        secondary: { label: t('stepFlow.later'), onClick: close },
    };

    if (open && stage === 'room') {
        return <CreateChannelDialog open onOpenChange={next => !next && close()} />;
    }

    const isCreated = stage === 'profile' || stage === 'done';
    const step =
        stage === 'name' ? nameStep : stage === 'detail' ? detailStep : stage === 'profile' ? profile.step : doneStep;

    return (
        <StepFlowDialog
            open={open}
            title={t('createPlace.title')}
            step={step}
            busy={submitting || (stage === 'profile' && profile.busy)}
            dirty={
                stage === 'profile'
                    ? profile.dirty
                    : !isCreated && !unswitchedPlace && (trimmed.length > 0 || !!avatar || desc.trim().length > 0)
            }
            exit={
                stage === 'profile'
                    ? {
                          title: t('placeProfileCreate.exitTitle'),
                          description: t('placeProfileCreate.exitDescription'),
                          leaveLabel: t('placeProfileCreate.exitLeave'),
                          continueLabel: t('placeProfileCreate.exitContinue'),
                      }
                    : {
                          title: t('createPlace.exitTitle'),
                          description: t('createPlace.exitDescription'),
                          leaveLabel: t('createPlace.exitLeave'),
                          continueLabel: t('createPlace.exitContinue'),
                      }
            }
            notice={stage === 'profile' ? profile.notice : notice}
            closeLabel={t('createPlace.close')}
            onExit={close}
        />
    );
};
