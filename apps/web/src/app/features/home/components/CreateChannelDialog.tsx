import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { cn } from '@chatic/design-system-primitives';
import { AVATAR_IMAGE, prepareImage } from '@chatic/host-web-browser';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';

import { FloatingButton, ProfileAvatar, Text, TextField, Toast } from '@chatic/design-system-components-mobile';
import { AlertDialog, ModalTopBar } from '@chatic/design-system-patterns-mobile';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@chatic/design-system-primitives/components/ui/dialog';

import {
    CTA_BASE_PADDING,
    KeyboardSafeAreaSpacer,
    keyboardSafeBottom,
} from '../../../ui/layouts/KeyboardSafeAreaSpacer';
import { useKeyboardOpen } from '../../../ui/hooks/useKeyboardOpen';
import { ROUTES } from '../../../routes/paths';
import { useCreateChannel } from '../../channels/hooks';

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const NAME_MAX = 20;

interface Notice {
    variant: 'positive' | 'error';
    message: string;
}

interface CreateChannelDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

const logImageEncodeFailure = (error: unknown, file: File): void =>
    logger.warn('CHANNEL', 'channel image encoding failed', {
        error,
        data: { sizeBytes: file.size, type: file.type },
    });

export const CreateChannelDialog = ({ open, onOpenChange }: CreateChannelDialogProps) => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { createChannel } = useCreateChannel();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const keyboardOpen = useKeyboardOpen();

    const [name, setName] = useState('');
    const [thumbnail, setThumbnail] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [alertOpen, setAlertOpen] = useState(false);
    const [notice, setNotice] = useState<Notice | null>(null);

    useEffect(() => {
        if (open) {
            setName('');
            setThumbnail('');
            setSubmitting(false);
            setAlertOpen(false);
            setNotice(null);
        }
    }, [open]);

    const trimmed = name.trim();
    const isOverLimit = name.length > NAME_MAX;
    const isValidName = trimmed.length >= 1 && !isOverLimit;
    const canSubmit = isValidName && !submitting;

    const handleImageClick = () => fileInputRef.current?.click();

    const handleImageChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        if (file.size > MAX_IMAGE_SIZE) {
            setNotice({ variant: 'error', message: t('createChannel.imageSizeError') });
            return;
        }
        try {
            const { avatar: base64 } = await prepareImage(file, AVATAR_IMAGE);
            if (!base64) throw new Error('Failed to prepare avatar image');
            setThumbnail(base64);
            setNotice(null);
        } catch (error) {
            logImageEncodeFailure(error, file);
            setNotice({ variant: 'error', message: t('createChannel.imageSizeError') });
        }
    };

    const requestClose = () => {
        if (submitting) return;
        if (trimmed.length > 0 || thumbnail) setAlertOpen(true);
        else onOpenChange(false);
    };

    const handleSubmit = async () => {
        if (!canSubmit) return;
        setSubmitting(true);
        setNotice(null);
        try {
            const created = await createChannel({
                stereo: 'private',
                name: trimmed,
                thumbnail: thumbnail || undefined,
            });
            flushSync(() => onOpenChange(false));
            if (created.id) navigate(ROUTES.channels.room(created.id));
        } catch (error) {
            logger.error('CHANNEL', 'Failed to create group room', { error });
            setNotice({ variant: 'error', message: t('createChannel.saveError') });
            setSubmitting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={next => !next && requestClose()}>
            <DialogContent
                className="flex h-full max-h-[100dvh] w-full flex-col rounded-none bg-background p-0"
                hideClose
                variant="slide-up"
                style={{ paddingTop: 0, paddingBottom: 0 }}
            >
                <DialogTitle className="sr-only">{t('createChannel.title')}</DialogTitle>
                <DialogDescription className="sr-only">{t('createChannel.subtitle')}</DialogDescription>

                <div data-chrome-root className="relative flex h-full w-full flex-col">
                    <div className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto', keyboardOpen && 'pb-16')}>
                        <ModalTopBar
                            onClose={requestClose}
                            closeLabel={t('createChannel.close')}
                            className="sticky top-0 z-20 shrink-0"
                        />

                        <div className="flex flex-col gap-2 px-4 py-4 text-center">
                            <Text
                                as="h1"
                                className="whitespace-pre-line break-keep text-[20px] font-semibold leading-[1.35] tracking-[-0.1px] text-foreground"
                            >
                                {t('createChannel.title')}
                            </Text>
                            <Text className="whitespace-pre-line break-keep text-[14px] font-medium leading-[1.45] tracking-[-0.07px] text-description">
                                {t('createChannel.subtitle')}
                            </Text>
                        </div>

                        <div className={cn('flex flex-col gap-8 pt-10', keyboardOpen ? 'pb-4' : 'pb-10')}>
                            <div className="flex flex-col items-center gap-4 px-[18px]">
                                <span onMouseDown={event => event.preventDefault()}>
                                    <ProfileAvatar
                                        src={thumbnail || undefined}
                                        glyph="group"
                                        onSelect={handleImageClick}
                                        selectLabel={t('createChannel.photoLabel')}
                                    />
                                </span>
                                <div className="flex flex-col items-center gap-0.5">
                                    <Text variant="label" className="text-label">
                                        {t('createChannel.photoLabel')}
                                    </Text>
                                    <Text variant="caption" className="text-placeholder">
                                        {t('createChannel.photoOptional')}
                                    </Text>
                                </div>
                            </div>

                            <TextField
                                label={t('createChannel.nameLabel')}
                                required
                                value={name}
                                onChange={setName}
                                maxLength={NAME_MAX}
                                enforceMaxLength={false}
                                placeholder={t('createChannel.namePlaceholder')}
                                description={t('createChannel.nameHint')}
                                error={isOverLimit ? t('createChannel.nameHint') : undefined}
                            />
                        </div>

                        <input
                            aria-hidden="true"
                            ref={fileInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handleImageChange}
                            className="hidden"
                        />
                    </div>

                    <div
                        data-chrome-overlay="bottom"
                        className={cn('shrink-0', keyboardOpen && 'absolute inset-x-0 z-10')}
                        style={keyboardOpen ? { bottom: keyboardSafeBottom(CTA_BASE_PADDING) } : undefined}
                    >
                        {notice && (
                            <div className="pointer-events-none flex shrink-0 justify-center px-4 pb-2">
                                <Toast variant={notice.variant}>{notice.message}</Toast>
                            </div>
                        )}

                        <FloatingButton
                            label={t('createChannel.done')}
                            loading={submitting}
                            disabled={!canSubmit}
                            onClick={handleSubmit}
                            wrapperClassName={cn(keyboardOpen && 'bg-transparent pt-3 shadow-none before:hidden')}
                        />
                    </div>
                    <KeyboardSafeAreaSpacer />
                </div>

                <AlertDialog
                    open={alertOpen}
                    onOpenChange={setAlertOpen}
                    title={t('createChannel.exitTitle')}
                    description={t('createChannel.exitDescription')}
                    cancelLabel={t('createChannel.exitLeave')}
                    onCancel={() => onOpenChange(false)}
                    confirmLabel={t('createChannel.exitContinue')}
                    onConfirm={() => undefined}
                />
            </DialogContent>
        </Dialog>
    );
};
