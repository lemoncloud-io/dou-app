import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { AVATAR_IMAGE, prepareImage } from '@chatic/host-web-browser';

import { FloatingButton, ProfileAvatar, Text, TextField } from '@chatic/design-system-components-mobile';

import { useUpdateProfile } from '../hooks';
import { useMyUser } from '../../../hooks';
import { haptics } from '../../../bridge/haptics';
import { PageHeader } from '../../../ui/components';
import { KeyboardAwareLayout, fixedViewportScreen } from '../../../ui/layouts';

const MAX_NAME_LENGTH = 30;
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

const logImageEncodeFailure = (error: unknown, file: File): void =>
    logger.warn('PROFILE', 'profile image encoding failed', {
        error,
        data: { sizeBytes: file.size, type: file.type },
    });

export const ProfileEditPage = () => {
    const navigate = useNavigateWithTransition();
    const { t } = useTranslation();
    const profile = useMyUser();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const { mutateAsync: updateProfile, isPending } = useUpdateProfile();
    const { toast } = useToast();

    const initialRef = useRef({ name: '', imageUrl: '', initialized: false });
    const [name, setName] = useState((profile?.name || '').slice(0, MAX_NAME_LENGTH));
    const [imageUrl, setImageUrl] = useState(profile?.photo || '');
    const [imageSizeError, setImageSizeError] = useState(false);

    useEffect(() => {
        if (profile && !initialRef.current.initialized) {
            const initName = profile.name || '';
            const initImage = profile.photo || '';
            initialRef.current = { name: initName, imageUrl: initImage, initialized: true };
            if (!name && initName) setName(initName.slice(0, MAX_NAME_LENGTH));
            if (!imageUrl && initImage) setImageUrl(initImage);
        }
    }, [profile]);

    const hasChanges = name !== initialRef.current.name || imageUrl !== initialRef.current.imageUrl;
    const isValid = name.trim().length > 0 && name.length <= MAX_NAME_LENGTH;

    const handleSave = async () => {
        if (!isValid || !hasChanges) return;

        try {
            await updateProfile({
                name: name.trim(),
                photo: imageUrl !== initialRef.current.imageUrl ? imageUrl : undefined,
            });

            haptics.play('success');
            toast({ title: t('profileEdit.saveSuccess') });
            navigate(-1);
        } catch (error) {
            logger.error('PROFILE', 'Failed to update profile', { error });
        }
    };

    const handleImageClick = () => {
        fileInputRef.current?.click();
    };

    const handleImageChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        if (file.size > MAX_IMAGE_SIZE) {
            setImageSizeError(true);
            event.target.value = '';
            return;
        }

        setImageSizeError(false);

        try {
            const { avatar: base64 } = await prepareImage(file, AVATAR_IMAGE);
            if (!base64) throw new Error('Failed to prepare avatar image');
            setImageUrl(base64);
        } catch (error) {
            logImageEncodeFailure(error, file);
            setImageSizeError(true);
        }

        event.target.value = '';
    };

    return (
        <KeyboardAwareLayout
            className={fixedViewportScreen}
            headerSafeArea={false}
            header={<PageHeader title={t('profileEdit.title')} />}
            footer={
                <FloatingButton
                    label={t('profileEdit.save')}
                    disabled={!isValid || !hasChanges || isPending}
                    loading={isPending}
                    onClick={handleSave}
                />
            }
        >
            <div className="flex flex-col gap-8 py-10">
                <div className="flex flex-col items-center gap-4 px-[18px]">
                    <ProfileAvatar
                        src={imageUrl || undefined}
                        glyph="user"
                        onSelect={handleImageClick}
                        selectLabel={t('profileEdit.photoLabel')}
                    />
                    <div className="flex flex-col items-center gap-0.5">
                        <Text variant="label" className="text-label">
                            {t('profileEdit.photoLabel')}
                        </Text>
                        <Text variant="caption" className="text-placeholder">
                            {t('profileEdit.photoOptional')}
                        </Text>
                    </div>
                    {imageSizeError && (
                        <Text variant="caption" className="text-destructive">
                            {t('profileEdit.imageSizeError')}
                        </Text>
                    )}
                </div>

                <TextField
                    label={t('profileEdit.nameLabel')}
                    required
                    value={name}
                    onChange={value => setName(value.slice(0, MAX_NAME_LENGTH))}
                    maxLength={MAX_NAME_LENGTH}
                    description={t('profileEdit.nameHint', { max: MAX_NAME_LENGTH })}
                />

                <input
                    aria-hidden="true"
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleImageChange}
                    className="hidden"
                />
            </div>
        </KeyboardAwareLayout>
    );
};
