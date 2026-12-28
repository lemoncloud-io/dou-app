import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { IconCameraSolid, IconImage, IconTrash } from '@chatic/design-system-assets/icons';
import { ProfileAvatar, type ProfileAvatarProps } from '@chatic/design-system-components-mobile';
import { BottomSheet, SheetAction } from '@chatic/design-system-patterns-mobile';
import { draftAvatar, hasAvatar, runtime, type AvatarRef } from '@chatic/runtime-react';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { type CameraBlockReason, usePickImage } from '../../hooks/usePickImage';

import type { AvatarChange } from '../../utils/prepareAvatar';

export interface PhotoFieldProps {
    change: AvatarChange;
    current?: AvatarRef;
    onChange: (next: AvatarChange) => void;
    onError: () => void;
    selectLabel: string;
    glyph?: ProfileAvatarProps['glyph'];
    readOnly?: boolean;
    children?: ReactNode;
    className?: string;
}

export const PhotoField = ({
    change,
    current,
    onChange,
    onError,
    selectLabel,
    glyph,
    readOnly = false,
    children,
    className,
}: PhotoFieldProps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const [sheetOpen, setSheetOpen] = useState(false);

    const onCameraBlocked = (reason: CameraBlockReason) =>
        toast({
            title: t(reason === 'refused' ? 'photoSheet.cameraRefused' : 'photoSheet.tapAgain'),
            variant: reason === 'refused' ? 'destructive' : undefined,
        });
    const photo = usePickImage({ onPicked: onChange, onError, onCameraBlocked });

    const shown = draftAvatar(change, current);
    const removal = hasAvatar(current) ? null : undefined;

    const choose = (action: () => void) => () => {
        action();
        setSheetOpen(false);
    };

    return (
        <div className={cn('flex flex-col items-center', className)}>
            <runtime.avatar.AvatarSource avatar={shown}>
                {src => (
                    <ProfileAvatar
                        src={src}
                        glyph={glyph}
                        onSelect={readOnly ? undefined : () => setSheetOpen(true)}
                        selectLabel={selectLabel}
                    />
                )}
            </runtime.avatar.AvatarSource>
            {children}
            {!readOnly && (
                <>
                    <input aria-hidden="true" data-testid="photo-album-input" {...photo.inputProps} />
                    <input aria-hidden="true" data-testid="photo-camera-input" {...photo.cameraInputProps} />
                    <BottomSheet
                        open={sheetOpen}
                        onOpenChange={setSheetOpen}
                        title={t('photoSheet.title')}
                        description={t('photoSheet.description')}
                        hideHeader
                        showHandle
                        className="pb-8"
                    >
                        <div className="pt-6">
                            <SheetAction
                                icon={<IconImage size={22} aria-hidden="true" />}
                                label={t('photoSheet.album')}
                                onClick={choose(photo.open)}
                            />
                            <SheetAction
                                icon={<IconCameraSolid size={22} aria-hidden="true" />}
                                label={t('photoSheet.camera')}
                                onClick={choose(photo.openCamera)}
                            />
                            {hasAvatar(shown) && (
                                <SheetAction
                                    icon={<IconTrash size={22} aria-hidden="true" className="text-alert-red" />}
                                    label={t('photoSheet.remove')}
                                    className="[&>span:last-child]:text-alert-red"
                                    onClick={choose(() => onChange(removal))}
                                />
                            )}
                        </div>
                    </BottomSheet>
                </>
            )}
        </div>
    );
};
