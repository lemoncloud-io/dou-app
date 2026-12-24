import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { draftAvatar, recordAvatar, runtime } from '@chatic/runtime-react';
import { cn } from '@chatic/design-system-primitives';
import { FloatingButton, ProfileAvatar, Text, TextField, Textarea } from '@chatic/design-system-components-mobile';
import { ModalTopBar } from '@chatic/design-system-patterns-mobile';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@chatic/design-system-primitives/components/ui/dialog';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { useKeyboardOpen } from '../../../ui/hooks/useKeyboardOpen';
import { KeyboardSafeAreaSpacer } from '../../../ui/layouts/KeyboardSafeAreaSpacer';
import { prepareAvatar, type AvatarChange } from '../../../utils/prepareAvatar';
import { useChannel, useChannelMutations } from '../hooks';

interface UpdateChannelDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    channelId?: string;
}

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const CHANNEL_NAME_MAX = 20;
const CHANNEL_DESC_MAX = 250;

const DESC_BOX_HEIGHT = 116;
const SHRINK_TRANSITION = 'duration-[250ms] ease-out motion-reduce:transition-none';

const logImageEncodeFailure = (error: unknown, file: File): void =>
    logger.warn('CHANNEL', 'channel image encoding failed', {
        error,
        data: { sizeBytes: file.size, type: file.type },
    });

export const UpdateChannelDialog = ({ open, onOpenChange, channelId }: UpdateChannelDialogProps) => {
    const { t } = useTranslation();
    const { channel } = useChannel(channelId ?? null);
    const { updateChannel, isPending } = useChannelMutations();
    const { toast } = useToast();
    const isTyping = useKeyboardOpen();
    const fileInputRef = useRef<HTMLInputElement>(null);

    const isOwner = !!channel?.isOwner;
    const roomName = channel?.name ?? '';
    const roomDesc = (channel?.desc ?? '').trim();

    const [name, setName] = useState('');
    const [desc, setDesc] = useState('');
    const [avatar, setAvatar] = useState<AvatarChange>();
    const [imageSizeError, setImageSizeError] = useState(false);
    const seededRef = useRef(false);

    useEffect(() => {
        if (open && channel && !seededRef.current) {
            seededRef.current = true;
            setName(channel.name ?? '');
            setDesc((channel.desc ?? '').trim());
            setAvatar(undefined);
            setImageSizeError(false);
        } else if (!open) {
            seededRef.current = false;
        }
    }, [open, channel]);

    const trimmedName = name.trim();
    const trimmedDesc = desc.trim();
    const isNameDirty = trimmedName.length > 0 && trimmedName !== roomName;
    const isDescDirty = trimmedDesc !== roomDesc;
    const isImageDirty = avatar !== undefined;
    const isDirty = isNameDirty || isDescDirty || isImageDirty;
    const pending = isPending.update;
    const canSubmit =
        isOwner &&
        trimmedName.length > 0 &&
        name.length <= CHANNEL_NAME_MAX &&
        desc.length <= CHANNEL_DESC_MAX &&
        isDirty &&
        !pending;

    const handleImageClick = () => fileInputRef.current?.click();

    const handleImageChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        if (file.size > MAX_IMAGE_SIZE) {
            setImageSizeError(true);
            return;
        }
        setImageSizeError(false);
        try {
            setAvatar(await prepareAvatar(file));
        } catch (error) {
            logImageEncodeFailure(error, file);
            setImageSizeError(true);
        }
    };

    const handleSubmit = async () => {
        if (!channelId || !canSubmit) return;
        try {
            await updateChannel(
                {
                    channelId,
                    ...(isNameDirty && { name: trimmedName }),
                    ...(isDescDirty && { desc: trimmedDesc }),
                },
                avatar
            );
            toast({ title: t('updateChannel.success') });
            onOpenChange(false);
        } catch (error) {
            logger.error('CHAT', 'Failed to update channel info', { error, data: { channelId, isOwner } });
            toast({ title: t('updateChannel.error'), variant: 'destructive' });
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="flex h-full max-h-[100dvh] w-full flex-col rounded-none bg-background p-0"
                hideClose
                variant="slide-up"
                style={{ paddingTop: 0, paddingBottom: 0 }}
            >
                <DialogTitle className="sr-only">{t('updateChannel.readOnlyTitle')}</DialogTitle>
                <DialogDescription className="sr-only">{t('updateChannel.descHint')}</DialogDescription>

                <div className="flex h-full w-full flex-col">
                    <ModalTopBar
                        title={t('updateChannel.readOnlyTitle')}
                        onClose={() => onOpenChange(false)}
                        closeLabel={t('common.close')}
                    />

                    <div
                        className={cn(
                            'flex min-h-0 flex-1 flex-col overflow-y-auto transition-[gap,padding]',
                            SHRINK_TRANSITION,
                            isTyping ? 'gap-6 py-4' : 'gap-8 py-6'
                        )}
                    >
                        <div
                            className={cn(
                                'flex flex-col items-center px-4 transition-[gap]',
                                SHRINK_TRANSITION,
                                isTyping ? 'gap-0' : 'gap-2'
                            )}
                        >
                            <runtime.avatar.AvatarSource avatar={draftAvatar(avatar, recordAvatar(channel))}>
                                {src => (
                                    <ProfileAvatar
                                        src={src}
                                        glyph="group"
                                        onSelect={isOwner ? handleImageClick : undefined}
                                        selectLabel={t('updateChannel.selectPhoto')}
                                    />
                                )}
                            </runtime.avatar.AvatarSource>
                            {isOwner && (
                                <div
                                    className={cn(
                                        'grid transition-[grid-template-rows,opacity]',
                                        SHRINK_TRANSITION,
                                        isTyping ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'
                                    )}
                                    aria-hidden={isTyping}
                                >
                                    <div className="min-h-0 overflow-hidden">
                                        <Text variant="caption" className="text-description">
                                            {t('updateChannel.photoHint')}
                                        </Text>
                                    </div>
                                </div>
                            )}
                            {imageSizeError && (
                                <Text variant="caption" className="text-destructive">
                                    {t('placeEdit.imageSizeError')}
                                </Text>
                            )}
                        </div>

                        <TextField
                            label={t('updateChannel.nameFieldLabel')}
                            value={name}
                            onChange={setName}
                            maxLength={CHANNEL_NAME_MAX}
                            placeholder={roomName || t('updateChannel.namePlaceholder')}
                            disabled={!isOwner}
                        />

                        <Textarea
                            label={t('updateChannel.descFieldLabel')}
                            value={desc}
                            onChange={value => setDesc(value.slice(0, CHANNEL_DESC_MAX))}
                            maxLength={CHANNEL_DESC_MAX}
                            placeholder={t('updateChannel.descPlaceholder')}
                            description={t('updateChannel.descHint', { length: desc.length, max: CHANNEL_DESC_MAX })}
                            height={DESC_BOX_HEIGHT}
                            disabled={!isOwner}
                        />

                        {isOwner && (
                            <input
                                aria-hidden="true"
                                ref={fileInputRef}
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                onChange={handleImageChange}
                                className="hidden"
                            />
                        )}
                    </div>

                    <FloatingButton
                        label={pending ? t('updateChannel.updating') : t('updateChannel.done')}
                        loading={pending}
                        disabled={!canSubmit}
                        onClick={handleSubmit}
                        wrapperClassName="shrink-0"
                    />
                    <KeyboardSafeAreaSpacer />
                </div>
            </DialogContent>
        </Dialog>
    );
};
