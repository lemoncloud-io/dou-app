import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { AVATAR_IMAGE, prepareImage } from '@chatic/host-web-browser';
import { cn } from '@chatic/design-system-primitives';
import { Button, FloatingButton, Text } from '@chatic/design-system-components-mobile';
import { IconCameraSolid, IconGroup } from '@chatic/design-system-assets/icons';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@chatic/design-system-primitives/components/ui/dialog';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { useKeyboardOpen } from '../../../ui/hooks/useKeyboardOpen';
import { KeyboardSafeAreaSpacer } from '../../../ui/layouts/KeyboardSafeAreaSpacer';
import { useChannel, useChannelMutations } from '../hooks';

interface UpdateChannelDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    channelId?: string;
}

type FocusedField = 'name' | 'desc' | null;

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const CHANNEL_NAME_MAX = 20;
const CHANNEL_DESC_MAX = 250;

const HEADER_ACTION =
    'flex h-11 min-w-11 shrink-0 items-center justify-center px-2 text-[16px] font-medium leading-[26px] tracking-[-0.08px]';
const FIELD_LABEL = 'text-[14px] font-semibold leading-[18px] tracking-[0.07px] text-label';
const FIELD_COUNT = 'shrink-0 text-[13px] font-medium leading-[1.385] tracking-[0.25px] text-label/[0.74] tabular-nums';
const FIELD_INPUT =
    'w-full bg-transparent text-[16px] font-medium leading-[1.45] text-foreground outline-none placeholder:text-placeholder';

const logImageEncodeFailure = (error: unknown, file: File): void =>
    logger.warn('CHANNEL', 'channel image encoding failed', {
        error,
        data: { sizeBytes: file.size, type: file.type },
    });

const FOCUS_SETTLE_MS = 300;

const revealAfterKeyboard = (target: HTMLElement) => {
    setTimeout(() => {
        if (document.activeElement === target) target.scrollIntoView?.({ block: 'nearest' });
    }, FOCUS_SETTLE_MS);
};

export const UpdateChannelDialog = ({ open, onOpenChange, channelId }: UpdateChannelDialogProps) => {
    const { t } = useTranslation();
    const { channel } = useChannel(channelId ?? null);
    const { updateChannel, isPending } = useChannelMutations();
    const { toast } = useToast();
    const keyboardOpen = useKeyboardOpen();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const nameInputRef = useRef<HTMLInputElement>(null);
    const descInputRef = useRef<HTMLTextAreaElement>(null);

    const isOwner = !!channel?.isOwner;
    const roomName = channel?.name ?? '';
    const roomDesc = (channel?.desc ?? '').trim();
    const roomThumbnail = channel?.thumbnail ?? '';

    const [name, setName] = useState('');
    const [desc, setDesc] = useState('');
    const [thumbnail, setThumbnail] = useState('');
    const [imageSizeError, setImageSizeError] = useState(false);
    const [focused, setFocused] = useState<FocusedField>(null);
    const seededRef = useRef(false);

    useEffect(() => {
        if (open && channel && !seededRef.current) {
            seededRef.current = true;
            setName(channel.name ?? '');
            setDesc((channel.desc ?? '').trim());
            setThumbnail(channel.thumbnail ?? '');
            setImageSizeError(false);
        } else if (!open) {
            seededRef.current = false;
            setFocused(null);
        }
    }, [open, channel]);

    const trimmedName = name.trim();
    const trimmedDesc = desc.trim();
    const isNameDirty = trimmedName.length > 0 && trimmedName !== roomName;
    const isDescDirty = trimmedDesc !== roomDesc;
    const isImageDirty = thumbnail !== roomThumbnail;
    const isDirty = isNameDirty || isDescDirty || isImageDirty;
    const pending = isPending.update;
    const canSubmit =
        isOwner &&
        trimmedName.length > 0 &&
        name.length <= CHANNEL_NAME_MAX &&
        desc.length <= CHANNEL_DESC_MAX &&
        isDirty &&
        !pending;

    const compact = keyboardOpen && focused !== null;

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
            const { avatar: base64 } = await prepareImage(file, AVATAR_IMAGE);
            if (!base64) throw new Error('Failed to prepare avatar image');
            setThumbnail(base64);
        } catch (error) {
            logImageEncodeFailure(error, file);
            setImageSizeError(true);
        }
    };

    const handleSubmit = async () => {
        if (!channelId || !canSubmit) return;
        try {
            await updateChannel({
                channelId,
                ...(isNameDirty && { name: trimmedName }),
                ...(isDescDirty && { desc: trimmedDesc }),
                ...(isImageDirty && { thumbnail }),
            });
            toast({ title: t('updateChannel.success') });
            onOpenChange(false);
        } catch (error) {
            logger.error('CHAT', 'Failed to update channel info', { error, data: { channelId, isOwner } });
            toast({ title: t('updateChannel.error'), variant: 'destructive' });
        }
    };

    const handleFocus = (field: Exclude<FocusedField, null>) => (event: React.FocusEvent<HTMLElement>) => {
        setFocused(field);
        revealAfterKeyboard(event.currentTarget);
    };
    const handleBlur = () => setFocused(null);

    const thumbnailView = (size: 'large' | 'small') => (
        <span
            className={cn(
                'flex shrink-0 items-center justify-center overflow-hidden bg-brand-ink',
                size === 'large' ? 'size-24 rounded-[24px]' : 'size-8 rounded-[8px]'
            )}
        >
            {thumbnail ? (
                <img src={thumbnail} alt="" className="h-full w-full object-cover" />
            ) : (
                <IconGroup size={size === 'large' ? 54 : 18} className="text-white" />
            )}
        </span>
    );

    const saveLabel = pending ? t('updateChannel.updating') : t('updateChannel.save');
    const doneLabel = pending ? t('updateChannel.updating') : t('updateChannel.done');

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="flex h-full max-h-[100dvh] w-full flex-col rounded-none bg-background p-0"
                hideClose
                variant="slide-up"
                style={{ paddingTop: 0, paddingBottom: 0 }}
            >
                <DialogTitle className="sr-only">{t('updateChannel.readOnlyTitle')}</DialogTitle>
                <DialogDescription className="sr-only">{t('updateChannel.photoHint')}</DialogDescription>

                <div className="flex h-full w-full flex-col">
                    <header className="flex w-full shrink-0 items-center justify-between px-2 pb-2 pt-[calc(var(--safe-top,0px)+0.5rem)]">
                        <button
                            type="button"
                            onClick={() => onOpenChange(false)}
                            className={cn(HEADER_ACTION, 'text-foreground')}
                        >
                            {t('updateChannel.cancel')}
                        </button>
                        <p className="min-w-0 flex-1 truncate text-center text-[16px] font-semibold leading-[26px] tracking-[-0.08px] text-foreground">
                            {t('updateChannel.readOnlyTitle')}
                        </p>
                        <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={!canSubmit}
                            className={cn(HEADER_ACTION, 'font-semibold text-primary-ink disabled:text-placeholder')}
                        >
                            {saveLabel}
                        </button>
                    </header>

                    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                        {compact ? (
                            <button
                                type="button"
                                onClick={() => nameInputRef.current?.focus()}
                                className="mx-4 mt-2 flex shrink-0 items-center gap-3 text-left"
                                data-testid="update-channel-summary"
                            >
                                {thumbnailView('small')}
                                <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-foreground">
                                    {trimmedName || roomName}
                                </span>
                            </button>
                        ) : (
                            <div className="flex shrink-0 flex-col items-center gap-2 pb-6 pt-4">
                                {isOwner ? (
                                    <button
                                        type="button"
                                        onClick={handleImageClick}
                                        aria-label={t('updateChannel.selectPhoto')}
                                        className="relative inline-flex"
                                    >
                                        {thumbnailView('large')}
                                        <span className="absolute -bottom-1 -right-1 flex items-center justify-center rounded-full border-2 border-surface bg-muted p-1.5">
                                            <IconCameraSolid size={16} className="text-label" />
                                        </span>
                                    </button>
                                ) : (
                                    thumbnailView('large')
                                )}
                                {isOwner && (
                                    <Text className="text-[13px] text-description">{t('updateChannel.photoHint')}</Text>
                                )}
                                {imageSizeError && (
                                    <Text className="text-[12px] text-destructive">
                                        {t('placeEdit.imageSizeError')}
                                    </Text>
                                )}
                            </div>
                        )}

                        <div
                            className={cn(
                                'mx-4 flex flex-col rounded-[14px] border border-input-border bg-surface',
                                compact ? 'mt-3 min-h-0 flex-1' : 'shrink-0'
                            )}
                        >
                            <div
                                className={cn(
                                    'flex flex-col gap-2 px-4 py-3',
                                    compact && focused === 'desc' && 'shrink-0'
                                )}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <label htmlFor="update-channel-name" className={FIELD_LABEL}>
                                        {t('updateChannel.nameFieldLabel')}
                                    </label>
                                    <span className={FIELD_COUNT}>
                                        {name.length}/{CHANNEL_NAME_MAX}
                                    </span>
                                </div>
                                <input
                                    ref={nameInputRef}
                                    id="update-channel-name"
                                    value={name}
                                    maxLength={CHANNEL_NAME_MAX}
                                    onChange={e => setName(e.target.value)}
                                    onFocus={handleFocus('name')}
                                    onBlur={handleBlur}
                                    placeholder={roomName || t('updateChannel.namePlaceholder')}
                                    disabled={!isOwner}
                                    data-no-autoscroll
                                    className={FIELD_INPUT}
                                />
                            </div>
                            <div className="mx-4 h-px shrink-0 bg-input-border" />
                            <div
                                className={cn(
                                    'flex flex-col gap-2 px-4 py-3',
                                    compact && focused === 'desc' && 'min-h-0 flex-1'
                                )}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <label htmlFor="update-channel-desc" className={FIELD_LABEL}>
                                        {t('updateChannel.descFieldLabel')}
                                    </label>
                                    <span className={FIELD_COUNT}>
                                        {desc.length}/{CHANNEL_DESC_MAX}
                                    </span>
                                </div>
                                <textarea
                                    ref={descInputRef}
                                    id="update-channel-desc"
                                    value={desc}
                                    maxLength={CHANNEL_DESC_MAX}
                                    onChange={e => setDesc(e.target.value)}
                                    onFocus={handleFocus('desc')}
                                    onBlur={handleBlur}
                                    placeholder={t('updateChannel.descPlaceholder')}
                                    disabled={!isOwner}
                                    rows={3}
                                    data-no-autoscroll
                                    className={cn(
                                        FIELD_INPUT,
                                        'resize-none',
                                        compact && focused === 'desc' ? 'min-h-0 flex-1' : 'min-h-[72px]'
                                    )}
                                />
                            </div>
                        </div>

                        {!compact && (
                            <Text className="mx-5 mt-2 shrink-0 text-[12px] leading-[18px] text-description">
                                {t('updateChannel.descHint')}
                            </Text>
                        )}

                        {isOwner && (
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                onChange={handleImageChange}
                                className="hidden"
                            />
                        )}
                    </div>

                    {compact ? (
                        <div
                            className="flex shrink-0 items-center justify-between gap-3 border-t border-input-border bg-surface px-4 py-2"
                            data-testid="update-channel-keyboard-bar"
                        >
                            <Text className="min-w-0 flex-1 truncate text-[12px] text-description">
                                {t('updateChannel.keyboardHint')}
                            </Text>
                            <Button
                                size="sm"
                                onMouseDown={e => e.preventDefault()}
                                onClick={handleSubmit}
                                disabled={!canSubmit}
                                className="shrink-0 px-4"
                            >
                                {doneLabel}
                            </Button>
                        </div>
                    ) : (
                        <FloatingButton
                            label={doneLabel}
                            loading={pending}
                            disabled={!canSubmit}
                            onClick={handleSubmit}
                            wrapperClassName="shrink-0"
                        />
                    )}
                    <KeyboardSafeAreaSpacer />
                </div>
            </DialogContent>
        </Dialog>
    );
};
