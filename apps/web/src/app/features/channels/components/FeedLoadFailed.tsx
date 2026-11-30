import { RotateCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface FeedLoadFailedProps {
    onRetry: () => void;
}

export const FeedLoadFailed = ({ onRetry }: FeedLoadFailedProps) => {
    const { t } = useTranslation();
    return (
        <button
            type="button"
            data-chat-load-failed
            onClick={onRetry}
            className="mx-auto flex items-center gap-1.5 rounded-full bg-brand-ink/5 px-3 py-1.5 text-[13px] text-muted-foreground"
        >
            <RotateCw size={14} aria-hidden />
            {t('chat.room.loadFailed')}
        </button>
    );
};
