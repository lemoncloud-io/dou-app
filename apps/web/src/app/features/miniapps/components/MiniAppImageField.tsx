import { useCallback, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { IconCameraSolid, IconImage, IconPlus } from '@chatic/design-system-assets/icons';
import {
    BottomSheet,
    PhotoCropScreen,
    SheetAction,
    type PhotoCropSource,
    type PhotoEdit,
} from '@chatic/design-system-patterns-mobile';
import { decodeImage } from '@chatic/host-web-browser';
import { hasAvatar, runtime, type AvatarRef } from '@chatic/runtime-react';

import { usePickPrepared } from '../../../hooks/usePickImage';
import { pickImageErrorKey } from '../../../utils/pickImageError';
import { bakeMiniAppImage } from '../utils/bakeMiniAppImage';
import type { MiniAppImageSlot } from '../utils/miniAppDetails';

const ASPECT = { thumbnail: '1:1', cover: '16:9' } as const;

interface PickedPhoto extends PhotoCropSource {
    file: File;
}

const preparePhoto = async (file: File): Promise<PickedPhoto> => {
    const decoded = await decodeImage(file);
    if (!decoded) throw new Error('The photo could not be read');
    return { file, src: URL.createObjectURL(file), width: decoded.width, height: decoded.height };
};

interface ImageFieldProps {
    slot: MiniAppImageSlot;
    image: AvatarRef;
    error?: string;
    disabled?: boolean;
    onPicked: (file: File) => void;
    onFailed: (key: string) => void;
    onLeave: () => void;
}

export const MiniAppImageField = ({ slot, image, error, disabled, onPicked, onFailed, onLeave }: ImageFieldProps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const labelId = useId();
    const helperId = useId();
    const [sheetOpen, setSheetOpen] = useState(false);
    const [photo, setPhoto] = useState<PickedPhoto | null>(null);
    const [baking, setBaking] = useState(false);

    const closePhoto = () => {
        if (photo) URL.revokeObjectURL(photo.src);
        setPhoto(null);
    };

    const picker = usePickPrepared({
        prepare: preparePhoto,
        onPicked: setPhoto,
        onError: useCallback(problem => onFailed(pickImageErrorKey(problem, 'miniApps.image.tooLarge')), [onFailed]),
        onCameraLate: () => toast({ title: t('photoSheet.tapAgain') }),
        albumLabel: t('photoSheet.album'),
    });

    const choose = (action: () => void) => () => {
        action();
        setSheetOpen(false);
    };

    const crop = async (edit: PhotoEdit) => {
        if (!photo) return;
        setBaking(true);
        const baked = await bakeMiniAppImage(photo.file, edit, slot).catch(() => null);
        setBaking(false);
        closePhoto();
        if (baked) onPicked(baked);
        else onFailed('photoSheet.readError');
    };

    const label = t(`miniApps.image.${slot}.label`);
    const filled = hasAvatar(image);

    return (
        <div className="flex flex-col gap-2 px-4">
            <span id={labelId} className="text-footnote font-semibold leading-[18px] tracking-[0.07px] text-label">
                {label}
            </span>
            <button
                type="button"
                aria-labelledby={labelId}
                aria-describedby={helperId}
                disabled={disabled}
                onClick={() => setSheetOpen(true)}
                data-image-slot={slot}
                className={cn(
                    'relative flex items-center justify-center rounded-3xl border bg-background transition-transform duration-150 active:scale-[0.98] disabled:active:scale-100 motion-reduce:transition-none',
                    slot === 'thumbnail' ? 'size-32' : 'aspect-video w-full',
                    error ? 'border-[1.5px] border-destructive' : 'border-border'
                )}
            >
                <runtime.avatar.AvatarSource avatar={image}>
                    {src =>
                        src ? (
                            <img src={src} alt="" draggable={false} className="size-full rounded-3xl object-cover" />
                        ) : (
                            <span className="flex flex-col items-center gap-2 px-6 text-center text-caption text-muted-foreground">
                                <IconImage size={28} aria-hidden="true" />
                                {slot === 'cover' && !filled && t('miniApps.image.cover.placeholder')}
                            </span>
                        )
                    }
                </runtime.avatar.AvatarSource>
                {filled && (
                    <span
                        aria-hidden="true"
                        className="absolute -bottom-1 -right-1 flex size-8 items-center justify-center rounded-full border-2 border-background bg-brand text-brand-foreground"
                    >
                        <IconPlus className="size-4" strokeWidth={2.5} />
                    </span>
                )}
            </button>
            <p
                id={helperId}
                className={cn('pl-0.5 text-tiny leading-[18px]', error ? 'text-destructive' : 'text-muted-foreground')}
            >
                {error ?? t(`miniApps.image.${slot}.hint`)}
            </p>

            <input aria-hidden="true" data-testid={`${slot}-album-input`} {...picker.inputProps} />
            <input aria-hidden="true" data-testid={`${slot}-camera-input`} {...picker.cameraInputProps} />
            <BottomSheet
                open={sheetOpen}
                onOpenChange={open => {
                    setSheetOpen(open);
                    if (!open) onLeave();
                }}
                title={label}
                description={t(`miniApps.image.${slot}.hint`)}
                hideHeader
                showHandle
                className="pb-8"
            >
                <div className="pt-6">
                    <SheetAction
                        icon={<IconImage size={22} aria-hidden="true" />}
                        label={t('photoSheet.album')}
                        onClick={choose(picker.open)}
                    />
                    <SheetAction
                        icon={<IconCameraSolid size={22} aria-hidden="true" />}
                        label={t('photoSheet.camera')}
                        onClick={choose(picker.openCamera)}
                    />
                </div>
            </BottomSheet>
            <PhotoCropScreen
                photo={photo}
                aspect={ASPECT[slot]}
                title={t(`miniApps.image.${slot}.cropTitle`)}
                hint={t(`miniApps.image.${slot}.cropHint`)}
                cancelLabel={t('common.cancel')}
                doneLabel={t('miniApps.image.cropDone')}
                busy={baking}
                onCancel={closePhoto}
                onDone={edit => void crop(edit)}
            />
        </div>
    );
};
