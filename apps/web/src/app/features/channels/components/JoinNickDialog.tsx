import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { X } from 'lucide-react';

import { logger } from '@chatic/logger';
import { draftAvatar, recordAvatar, runtime, type AvatarRef } from '@chatic/runtime-react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@chatic/design-system-primitives/components/ui/dialog';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { Button, IconButton, ProfileAvatar, Text, TextField } from '@chatic/design-system-components-mobile';
import { IconChevronRight } from '@chatic/design-system-assets/icons';

import { pickImageErrorKey, type PickImageError } from '../../../utils/pickImageError';
import { RecordAvatar } from '../../../ui/components/RecordAvatar';
import { KeyboardSafeAreaSpacer } from '../../../ui/layouts/KeyboardSafeAreaSpacer';
import { useMyProfile } from '../../../hooks';
import { prepareAvatar, type AvatarChange } from '../../../utils/prepareAvatar';
import { useChannel, useChannelMutations, useJoinMutations } from '../hooks';
import { resolveChannelAvatar } from '../lib/resolveChannelAvatar';

interface JoinNickDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    channelId?: string;
    variant?: 'self' | 'dm';
    fallbackName?: string;
    peerAvatar?: AvatarRef;
    peerHasLeft?: boolean;
    onReinvite?: () => void;
}

const MAX_NAME_LENGTH = 20;

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

export const JoinNickDialog = ({
    open,
    onOpenChange,
    channelId,
    variant = 'self',
    fallbackName,
    peerAvatar,
    peerHasLeft = false,
    onReinvite,
}: JoinNickDialogProps) => {
    const { t } = useTranslation();
    const { channel } = useChannel(channelId ?? null);
    const { updateJoin, isPending } = useJoinMutations();
    const { updateChannel, isPending: isChannelPending } = useChannelMutations();
    const { userId } = runtime.session.useSessionIdentity();
    const { profile } = useMyProfile();
    const { toast } = useToast();

    const isDm = variant === 'dm';
    const copy = isDm ? 'dmChat.name' : 'selfChat.name';

    const placeholderName = fallbackName ?? profile?.nick;

    const [name, setName] = useState('');
    const [avatar, setAvatar] = useState<AvatarChange>();
    const [imageError, setImageError] = useState<PickImageError | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const latestPick = useRef<File | null>(null);
    const seededRef = useRef(false);

    useEffect(() => {
        if (open && channel && !seededRef.current) {
            seededRef.current = true;
            setName(channel.$join?.nick ?? '');
            setAvatar(undefined);
            setImageError(null);
        } else if (!open) {
            seededRef.current = false;
            setName('');
            setAvatar(undefined);
            setImageError(null);
        }
    }, [open, channel]);

    const isNameDirty = name.trim() !== (channel?.$join?.nick ?? '').trim();
    const isPhotoDirty = !isDm && avatar !== undefined;
    const isSaving = isPending.update || isChannelPending.update;
    const canSubmit = (isNameDirty || isPhotoDirty) && !isSaving;

    const { avatar: selfAvatar } = resolveChannelAvatar({
        channel: { ...channel, stereo: 'self' },
        myAvatar: recordAvatar(profile),
    });

    const handleImageChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const input = event.target;
        const file = input.files?.[0];
        if (!file) return;
        latestPick.current = file;
        try {
            if (file.size > MAX_IMAGE_SIZE) {
                setImageError('tooLarge');
                return;
            }
            setImageError(null);
            setAvatar(await prepareAvatar(file));
        } catch (error) {
            logger.warn('CHANNEL', 'self chat image encoding failed', {
                error,
                data: { sizeBytes: file.size, type: file.type },
            });
            if (latestPick.current === file) setImageError('unreadable');
        } finally {
            if (latestPick.current === file) input.value = '';
        }
    };

    const handleSubmit = async () => {
        if (!channelId || !canSubmit) return;

        const joinUserId = channel?.$join?.userId ?? userId;
        if (isNameDirty && !joinUserId) {
            toast({ title: t(`${copy}.error`), variant: 'destructive' });
            return;
        }

        if (isPhotoDirty) {
            try {
                await updateChannel({ channelId }, avatar);
            } catch (error) {
                logger.error('CHAT', 'Failed to update self chat photo', { error, data: { channelId } });
                toast({ title: t('selfChat.name.infoError'), variant: 'destructive' });
                return;
            }
            if (!isNameDirty) {
                toast({ title: t('selfChat.name.infoSuccess') });
                onOpenChange(false);
                return;
            }
        }

        if (!joinUserId) return;

        try {
            const { delivered } = await updateJoin({ channelId, userId: joinUserId, nick: name.trim() } as never);
            delivered.catch(() => toast({ title: t(`${copy}.error`), variant: 'destructive' }));
            toast({ title: t(isPhotoDirty ? 'selfChat.name.infoSuccess' : `${copy}.success`) });
            onOpenChange(false);
        } catch (error) {
            logger.error('CHAT', 'Failed to update join nick', { error, data: { channelId, variant } });
            toast({ title: t(`${copy}.error`), variant: 'destructive' });
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="flex w-full flex-col rounded-none bg-background"
                hideClose
                variant="slide-up"
                style={{ paddingBottom: 0 }}
            >
                <DialogDescription className="sr-only">Edit my name for this room</DialogDescription>
                <div className="flex items-center justify-between bg-background px-1.5 py-3">
                    <div className="h-11 w-11" />
                    <DialogTitle className="text-body font-semibold leading-[1.625] tracking-[0.005em] text-foreground">
                        {t(`${copy}.title`)}
                    </DialogTitle>
                    <IconButton
                        onClick={() => onOpenChange(false)}
                        label={t('common.close')}
                        icon={<X className="h-6 w-6 text-foreground" />}
                    />
                </div>

                <form
                    onSubmit={event => {
                        event.preventDefault();
                        void handleSubmit();
                    }}
                    className="flex flex-1 flex-col overflow-auto"
                >
                    <div className="flex flex-col gap-6 pt-6">
                        {isDm && (
                            <div className="flex flex-col gap-5">
                                <p className="px-4 text-footnote leading-[1.45] tracking-[-0.07px] text-muted-foreground">
                                    {t(`${copy}.privateNote`)}
                                </p>
                                <div className="flex flex-col items-center gap-2">
                                    <RecordAvatar avatar={peerAvatar} alt={placeholderName ?? ''} size={86} />
                                    {peerHasLeft && (
                                        <p className="text-footnote leading-[1.45] tracking-[-0.07px] text-muted-foreground">
                                            {t('chat.settings.leftRoom')}
                                        </p>
                                    )}
                                </div>
                            </div>
                        )}
                        {!isDm && (
                            <div className="flex flex-col items-center gap-1.5">
                                <runtime.avatar.AvatarSource avatar={draftAvatar(avatar, selfAvatar)}>
                                    {src => (
                                        <ProfileAvatar
                                            src={src}
                                            glyph="user"
                                            onSelect={() => fileInputRef.current?.click()}
                                            selectLabel={t('updateChannel.selectPhoto')}
                                        />
                                    )}
                                </runtime.avatar.AvatarSource>
                                {imageError && (
                                    <Text className="text-tiny text-destructive">
                                        {t(pickImageErrorKey(imageError, 'placeEdit.imageSizeError'))}
                                    </Text>
                                )}
                                <input
                                    aria-hidden="true"
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    onChange={handleImageChange}
                                    className="hidden"
                                    data-testid="self-chat-photo-input"
                                />
                            </div>
                        )}
                        <TextField
                            label={t(`${copy}.label`)}
                            value={name}
                            onChange={setName}
                            maxLength={MAX_NAME_LENGTH}
                            placeholder={placeholderName || t(`${copy}.placeholder`)}
                            description={t(`${copy}.helper`)}
                        />
                    </div>

                    <div className="mt-auto">
                        <div className="flex flex-col gap-4 px-4 pb-4 pt-5">
                            {isDm && onReinvite && (
                                <Button
                                    variant="outline"
                                    size="lg"
                                    onClick={onReinvite}
                                    trailingIcon={<IconChevronRight className="size-[18px]" />}
                                >
                                    {t(`${copy}.reinvite`)}
                                </Button>
                            )}
                            <Button type="submit" size="lg" disabled={!canSubmit}>
                                {isSaving ? t(`${copy}.saving`) : t(`${copy}.done`)}
                            </Button>
                        </div>
                        <KeyboardSafeAreaSpacer />
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
};
