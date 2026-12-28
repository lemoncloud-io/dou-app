import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { pickImageErrorKey, type PickImageError } from '../../../utils/pickImageError';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { accountAvatar } from '@chatic/runtime-react';

import { Text, TextField } from '@chatic/design-system-components-mobile';

import { useUpdateProfile } from '../hooks';
import { useMyUser } from '../../../hooks';
import { haptics } from '../../../bridge/haptics';
import { EditScreen } from '../../../ui/components/EditScreen';
import { PhotoField } from '../../../ui/components/PhotoField';

import type { AvatarChange } from '../../../utils/prepareAvatar';

const MAX_NAME_LENGTH = 30;

export const ProfileEditPage = () => {
    const navigate = useNavigateWithTransition();
    const { t } = useTranslation();
    const profile = useMyUser();
    const { mutateAsync: updateProfile, isPending } = useUpdateProfile();
    const { toast } = useToast();

    const baselineOf = (source: typeof profile) =>
        source ? { name: (source.name || '').slice(0, MAX_NAME_LENGTH) } : null;
    const [baseline, setBaseline] = useState(() => baselineOf(profile));
    const [name, setName] = useState(baseline?.name ?? '');
    const [avatar, setAvatar] = useState<AvatarChange>();
    const [imageError, setImageError] = useState<PickImageError | null>(null);

    if (!baseline && profile) {
        const seeded = baselineOf(profile);
        setBaseline(seeded);
        if (!name && seeded?.name) setName(seeded.name);
    }

    const hasChanges = !!baseline && (name !== baseline.name || avatar !== undefined);
    const isValid = name.trim().length > 0 && name.length <= MAX_NAME_LENGTH;

    const handleSave = async () => {
        if (!isValid || !hasChanges) return false;

        try {
            await updateProfile({ name: name.trim(), avatar });

            haptics.play('success');
            toast({ title: t('profileEdit.saveSuccess') });
            return true;
        } catch (error) {
            logger.error('PROFILE', 'Failed to update profile', { error });
            haptics.play('error');
            toast({ title: t('profileEdit.saveFailed'), variant: 'destructive' });
            return false;
        }
    };

    return (
        <EditScreen
            container="page"
            title={t('profileEdit.title')}
            doneLabel={t('profileEdit.save')}
            canSubmit={isValid && hasChanges && !isPending}
            saving={isPending}
            dirty={hasChanges}
            exit={{
                title: t('profileEdit.exitTitle'),
                description: t('profileEdit.exitDescription'),
                leaveLabel: t('profileEdit.exitLeave'),
                continueLabel: t('profileEdit.exitContinue'),
            }}
            onSubmit={handleSave}
            onLeave={() => navigate(-1)}
        >
            <div className="flex flex-col gap-8 py-10">
                <PhotoField
                    change={avatar}
                    current={accountAvatar(profile)}
                    onChange={next => {
                        setAvatar(next);
                        setImageError(null);
                    }}
                    onError={setImageError}
                    glyph="user"
                    selectLabel={t('profileEdit.photoLabel')}
                    className="gap-4 px-[18px]"
                >
                    <div className="flex flex-col items-center gap-0.5">
                        <Text variant="label" className="text-label">
                            {t('profileEdit.photoLabel')}
                        </Text>
                        <Text variant="caption" className="text-placeholder">
                            {t('profileEdit.photoOptional')}
                        </Text>
                    </div>
                    {imageError && (
                        <Text variant="caption" className="text-destructive">
                            {t(pickImageErrorKey(imageError, 'profileEdit.imageSizeError'))}
                        </Text>
                    )}
                </PhotoField>

                <TextField
                    label={t('profileEdit.nameLabel')}
                    required
                    value={name}
                    onChange={value => setName(value.slice(0, MAX_NAME_LENGTH))}
                    maxLength={MAX_NAME_LENGTH}
                    description={t('profileEdit.nameHint', { max: MAX_NAME_LENGTH })}
                />
            </div>
        </EditScreen>
    );
};
