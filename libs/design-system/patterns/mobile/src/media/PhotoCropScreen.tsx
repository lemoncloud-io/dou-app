import * as Dialog from '@radix-ui/react-dialog';
import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';

import { VIEWER_MOTION } from '../overlay/viewerShell';
import { PhotoCropStage } from './PhotoCropStage';
import { IDENTITY_PHOTO_EDIT, setPhotoEditAspect, type CropAspect, type PhotoEdit } from './photoEdit';

export interface PhotoCropSource {
    src: string;
    width: number;
    height: number;
}

export interface PhotoCropScreenProps {
    photo: PhotoCropSource | null;
    aspect: Exclude<CropAspect, 'free' | 'original'>;
    title: string;
    hint: string;
    cancelLabel: string;
    doneLabel: string;
    busy?: boolean;
    onCancel: () => void;
    onDone: (edit: PhotoEdit) => void;
}

const FOOTER_BUTTON = 'h-12 flex-1 rounded-full text-body font-semibold disabled:opacity-40';

export const PhotoCropScreen = ({
    photo,
    aspect,
    title,
    hint,
    cancelLabel,
    doneLabel,
    busy = false,
    onCancel,
    onDone,
}: PhotoCropScreenProps) => {
    const [crop, setCrop] = React.useState<{ photo: PhotoCropSource; edit: PhotoEdit } | null>(null);
    if (photo && crop?.photo !== photo) {
        setCrop({ photo, edit: setPhotoEditAspect(IDENTITY_PHOTO_EDIT, aspect, photo) });
    }

    return (
        <Dialog.Root open={photo !== null} onOpenChange={open => !open && !busy && onCancel()}>
            <Dialog.Portal>
                <Dialog.Content
                    aria-describedby={undefined}
                    onInteractOutside={event => event.preventDefault()}
                    className={cn(
                        'fixed inset-0 z-50 flex flex-col overflow-hidden bg-black text-white outline-none',
                        'data-[state=closed]:!pointer-events-none',
                        'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0',
                        VIEWER_MOTION
                    )}
                >
                    <div className="shrink-0 pt-[var(--safe-top,0px)]">
                        <div className="flex h-14 items-center justify-center px-4">
                            <Dialog.Title className="truncate text-heading font-semibold">{title}</Dialog.Title>
                        </div>
                    </div>
                    <div className="relative min-h-0 flex-1 overflow-hidden">
                        {crop && (
                            <PhotoCropStage
                                src={crop.photo.src}
                                width={crop.photo.width}
                                height={crop.photo.height}
                                edit={crop.edit}
                                onChange={edit => !busy && setCrop({ photo: crop.photo, edit })}
                            />
                        )}
                    </div>
                    <div className="shrink-0 pb-[var(--safe-bottom,0px)]">
                        <p className="px-4 pt-3 text-center text-footnote text-white/70">{hint}</p>
                        <div className="flex gap-3 px-4 pb-4 pt-4">
                            <button
                                type="button"
                                disabled={busy}
                                onClick={onCancel}
                                className={cn(FOOTER_BUTTON, 'bg-white/20 text-white')}
                            >
                                {cancelLabel}
                            </button>
                            <button
                                type="button"
                                disabled={busy || !crop}
                                onClick={() => crop && onDone(crop.edit)}
                                className={cn(FOOTER_BUTTON, 'bg-primary text-primary-foreground')}
                            >
                                {doneLabel}
                            </button>
                        </div>
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
};
