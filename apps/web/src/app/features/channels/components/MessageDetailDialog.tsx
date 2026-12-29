import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@chatic/design-system-primitives/components/ui/dialog';
import { IconButton } from '@chatic/design-system-components-mobile';

import { MessageText } from './MessageText';

export interface MessageDetailDialogProps {
    message: { content: string; hidden?: boolean } | null;
    onClose: () => void;
}

export const MessageDetailDialog = ({ message, onClose }: MessageDetailDialogProps) => {
    const { t } = useTranslation();

    return (
        <Dialog open={!!message} onOpenChange={open => !open && onClose()}>
            <DialogContent variant="slide-up" hideClose className="flex flex-col gap-0 bg-background">
                <DialogDescription className="sr-only">View full message content</DialogDescription>
                <header className="relative flex min-h-[48px] items-center justify-center border-b border-border px-4 py-3">
                    <DialogTitle className="text-callout font-semibold text-foreground">
                        {t('chat.room.messageDetail')}
                    </DialogTitle>
                    <IconButton
                        onClick={onClose}
                        label={t('common.close')}
                        icon={<X size={20} className="text-muted-foreground" />}
                        size={32}
                        className="absolute right-3 outline-none active:bg-muted"
                    />
                </header>
                <div className="flex-1 overflow-y-auto px-4 py-3">
                    <p className="whitespace-pre-wrap break-all text-callout leading-[1.55] text-foreground">
                        {message &&
                            (message.hidden ? (
                                <span className="italic text-muted-foreground">{t('chat.room.deletedMessage')}</span>
                            ) : (
                                <MessageText text={message.content} />
                            ))}
                    </p>
                </div>
            </DialogContent>
        </Dialog>
    );
};
