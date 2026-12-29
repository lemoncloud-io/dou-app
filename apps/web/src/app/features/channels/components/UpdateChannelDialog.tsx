import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { cn } from '@chatic/design-system-primitives';
import { Text, TextField, Textarea } from '@chatic/design-system-components-mobile';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { recordAvatar } from '@chatic/runtime-react';

import { pickImageErrorKey, type PickImageError } from '../../../utils/pickImageError';
import { useKeyboardOpen } from '../../../ui/hooks/useKeyboardOpen';
import { EditScreen } from '../../../ui/components/EditScreen';
import { PhotoField } from '../../../ui/components/PhotoField';
import type { AvatarChange } from '../../../utils/prepareAvatar';
import { useChannel, useChannelMutations } from '../hooks';

interface UpdateChannelDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    channelId?: string;
}

const CHANNEL_NAME_MAX = 20;
const CHANNEL_DESC_MAX = 250;

const DESC_BOX_HEIGHT = 116;
const SHRINK_TRANSITION = 'duration-[250ms] ease-out motion-reduce:transition-none';

export const UpdateChannelDialog = ({ open, onOpenChange, channelId }: UpdateChannelDialogProps) => {
    const { t } = useTranslation();
    const { channel } = useChannel(channelId ?? null);
    const { updateChannel, isPending } = useChannelMutations();
    const { toast } = useToast();
    const isTyping = useKeyboardOpen();

    const isOwner = !!channel?.isOwner;
    const roomName = channel?.name ?? '';
    const roomDesc = (channel?.desc ?? '').trim();

    const [name, setName] = useState('');
    const [desc, setDesc] = useState('');
    const [avatar, setAvatar] = useState<AvatarChange>();
    const [imageError, setImageError] = useState<PickImageError | null>(null);
    const seededRef = useRef(false);

    useEffect(() => {
        if (open && channel && !seededRef.current) {
            seededRef.current = true;
            setName(channel.name ?? '');
            setDesc((channel.desc ?? '').trim());
            setAvatar(undefined);
            setImageError(null);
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

    const handleSubmit = async () => {
        if (!channelId || !canSubmit) return false;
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
            return true;
        } catch (error) {
            logger.error('CHAT', 'Failed to update channel info', { error, data: { channelId, isOwner } });
            toast({ title: t('updateChannel.error'), variant: 'destructive' });
            return false;
        }
    };

    return (
        <EditScreen
            container="dialog"
            open={open}
            title={t('updateChannel.readOnlyTitle')}
            description={t('updateChannel.dialogDescription')}
            doneLabel={t('updateChannel.done')}
            canSubmit={canSubmit}
            saving={pending}
            dirty={isOwner && isDirty}
            exit={{
                title: t('updateChannel.exitTitle'),
                description: t('updateChannel.exitDescription'),
                leaveLabel: t('updateChannel.exitLeave'),
                continueLabel: t('updateChannel.exitContinue'),
            }}
            onSubmit={handleSubmit}
            onLeave={() => onOpenChange(false)}
        >
            <div
                className={cn(
                    'flex flex-col transition-[gap,padding]',
                    SHRINK_TRANSITION,
                    isTyping ? 'gap-6 py-4' : 'gap-8 py-6'
                )}
            >
                <PhotoField
                    change={avatar}
                    current={recordAvatar(channel)}
                    onChange={next => {
                        setAvatar(next);
                        setImageError(null);
                    }}
                    onError={setImageError}
                    glyph="group"
                    readOnly={!isOwner}
                    selectLabel={t('updateChannel.selectPhoto')}
                    className={cn('px-4 transition-[gap]', SHRINK_TRANSITION, isTyping ? 'gap-0' : 'gap-2')}
                >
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
                                <Text variant="caption" className="text-muted-foreground">
                                    {t('updateChannel.photoHint')}
                                </Text>
                            </div>
                        </div>
                    )}
                    {imageError && (
                        <Text variant="caption" className="text-destructive">
                            {t(pickImageErrorKey(imageError, 'placeEdit.imageSizeError'))}
                        </Text>
                    )}
                </PhotoField>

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
            </div>
        </EditScreen>
    );
};
