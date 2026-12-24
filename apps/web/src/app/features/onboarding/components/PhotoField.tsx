import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { IconCameraSolid, IconImage, IconTrash } from '@chatic/design-system-assets/icons';
import { ProfileAvatar, type ProfileAvatarProps } from '@chatic/design-system-components-mobile';
import { BottomSheet, SheetAction } from '@chatic/design-system-patterns-mobile';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { type CameraBlockReason, usePickImage } from '../../../hooks/usePickImage';

export interface PhotoFieldProps {
    value: string;
    onChange: (next: string) => void;
    onError: () => void;
    selectLabel: string;
    glyph?: ProfileAvatarProps['glyph'];
    readOnly?: boolean;
    removable?: boolean;
    children?: ReactNode;
    className?: string;
}

export const PhotoField = ({
    value,
    onChange,
    onError,
    selectLabel,
    glyph,
    readOnly = false,
    removable = true,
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

    const choose = (action: () => void) => () => {
        action();
        setSheetOpen(false);
    };

    return (
        <div className={cn('flex flex-col items-center', className)}>
            <ProfileAvatar
                src={value || undefined}
                glyph={glyph}
                onSelect={readOnly ? undefined : () => setSheetOpen(true)}
                selectLabel={selectLabel}
            />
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
                            {removable && value && (
                                <SheetAction
                                    icon={<IconTrash size={22} aria-hidden="true" className="text-alert-red" />}
                                    label={t('photoSheet.remove')}
                                    className="[&>span:last-child]:text-alert-red"
                                    onClick={choose(() => onChange(''))}
                                />
                            )}
                        </div>
                    </BottomSheet>
                </>
            )}
        </div>
    );
};
