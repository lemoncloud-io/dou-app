import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { logger } from '@chatic/logger';
import { cn } from '@chatic/design-system-primitives';
import { pickImageErrorKey, type PickImageError } from '../../../utils/pickImageError';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { Text, TextField, Textarea } from '@chatic/design-system-components-mobile';

import { PageHeader } from '../../../ui';
import { useKeyboardOpen } from '../../../ui/hooks';
import { KeyboardAwareLayout, fixedViewportScreen } from '../../../ui/layouts';
import { EditScreen } from '../../../ui/components/EditScreen';
import { PhotoField } from '../../../ui/components/PhotoField';
import type { AvatarChange } from '../../../utils/prepareAvatar';

import type { MySiteView } from '@lemoncloud/chatic-backend-api';
import { recordAvatar, runtime } from '@chatic/runtime-react';

const MAX_NAME_LENGTH = 20;
const MAX_DESC_LENGTH = 100;
const DESC_BOX_HEIGHT = 116;

const SHRINK_TRANSITION = 'duration-[250ms] ease-out motion-reduce:transition-none';

export const PlaceEditPage = () => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { toast } = useToast();
    const { placeId } = useParams<{ placeId: string }>();
    const { place: placeRepo } = runtime.data.useRuntimeRepositories();

    const { updatePlace, isPending } = runtime.data.useUpdatePlace();
    const isTyping = useKeyboardOpen();

    const [place, setPlace] = useState<MySiteView | null>(null);
    const [name, setName] = useState('');
    const [desc, setDesc] = useState('');
    const [avatar, setAvatar] = useState<AvatarChange>();
    const [imageError, setImageError] = useState<PickImageError | null>(null);

    const initialName = place?.name ?? '';
    const initialDesc = place?.desc ?? '';

    useEffect(() => {
        if (!placeId) {
            setPlace(null);
            return;
        }
        return placeRepo.observeItem(placeId, setPlace);
    }, [placeRepo, placeId]);

    useEffect(() => {
        if (place && !place.isOwner) {
            navigate(-1);
        }
    }, [place, navigate]);

    const seededPlaceIdRef = useRef<string | null>(null);
    useEffect(() => {
        if (place && seededPlaceIdRef.current !== placeId) {
            seededPlaceIdRef.current = placeId ?? null;
            setName(place.name ?? '');
            setDesc(place.desc ?? '');
            setAvatar(undefined);
        }
    }, [place, placeId]);

    const isNameDirty = name !== initialName;
    const isDescDirty = desc !== initialDesc;
    const isImageDirty = avatar !== undefined;
    const isDirty = isNameDirty || isDescDirty || isImageDirty;
    const isNameValid = name.trim().length > 0 && name.length <= MAX_NAME_LENGTH;
    const canSubmit = isDirty && isNameValid && !isPending;

    const handleSubmit = async () => {
        if (!canSubmit || !placeId) return false;
        try {
            await updatePlace({
                id: placeId,
                name,
                ...(isDescDirty && { desc }),
                ...(isImageDirty && { avatar }),
            });
            toast({ title: t('placeEdit.saved') });
            return true;
        } catch (error) {
            logger.error('PLACE', 'place save failed', {
                error,
                data: { placeId, descChanged: isDescDirty, imageChanged: isImageDirty },
            });
            toast({ title: t('error.unknownError'), variant: 'destructive' });
            return false;
        }
    };

    const title = t('placeEdit.title');

    if (!place) {
        return (
            <KeyboardAwareLayout
                className={fixedViewportScreen}
                headerSafeArea={false}
                header={<PageHeader title={title} />}
            >
                <div className="flex min-h-full items-center justify-center">
                    <Text className="text-muted-foreground">{t('placeEdit.notFound')}</Text>
                </div>
            </KeyboardAwareLayout>
        );
    }

    return (
        <EditScreen
            container="page"
            title={title}
            doneLabel={t('placeEdit.confirm')}
            canSubmit={canSubmit}
            saving={isPending}
            dirty={isDirty && !!place.isOwner}
            exit={{
                title: t('placeEdit.exitTitle'),
                description: t('placeEdit.exitDescription'),
                leaveLabel: t('placeEdit.exitLeave'),
                continueLabel: t('placeEdit.exitContinue'),
            }}
            onSubmit={handleSubmit}
            onLeave={() => navigate(-1)}
        >
            <div
                className={cn(
                    'flex flex-col transition-[gap,padding]',
                    SHRINK_TRANSITION,
                    isTyping ? 'gap-6 py-4' : 'gap-8 py-10'
                )}
            >
                <PhotoField
                    change={avatar}
                    current={recordAvatar(place)}
                    onChange={next => {
                        setAvatar(next);
                        setImageError(null);
                    }}
                    onError={setImageError}
                    glyph="place"
                    selectLabel={t('placeEdit.changeImage')}
                    className={cn('px-[18px] transition-[gap]', SHRINK_TRANSITION, isTyping ? 'gap-0' : 'gap-4')}
                >
                    <div
                        className={cn(
                            'grid transition-[grid-template-rows,opacity]',
                            SHRINK_TRANSITION,
                            isTyping ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'
                        )}
                        aria-hidden={isTyping}
                    >
                        <div className="min-h-0 overflow-hidden">
                            <div className="flex flex-col items-center gap-0.5">
                                <Text variant="label" className="text-label">
                                    {t('placeEdit.photoLabel')}
                                </Text>
                                <Text variant="caption" className="text-placeholder">
                                    {t('placeEdit.photoOptional')}
                                </Text>
                            </div>
                        </div>
                    </div>
                    {imageError && (
                        <Text variant="caption" className="text-destructive">
                            {t(pickImageErrorKey(imageError, 'placeEdit.imageSizeError'))}
                        </Text>
                    )}
                </PhotoField>

                <TextField
                    label={t('placeEdit.nameLabel')}
                    required
                    value={name}
                    onChange={setName}
                    maxLength={MAX_NAME_LENGTH}
                    placeholder={t('placeEdit.namePlaceholder')}
                    description={t('placeEdit.nameDescription')}
                />

                <Textarea
                    label={t('placeEdit.descLabel')}
                    value={desc}
                    onChange={value => setDesc(value.slice(0, MAX_DESC_LENGTH))}
                    placeholder={t('placeEdit.descPlaceholder')}
                    description={t('placeEdit.descDescription')}
                    height={DESC_BOX_HEIGHT}
                />
            </div>
        </EditScreen>
    );
};
