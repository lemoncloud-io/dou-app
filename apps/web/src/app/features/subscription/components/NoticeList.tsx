import { AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface NoticeListProps {
    items: string[];
}

export const NoticeList = ({ items }: NoticeListProps) => {
    const { t } = useTranslation();
    if (items.length === 0) return null;

    return (
        <section className="flex w-full max-w-reading flex-col">
            <div className="flex items-center gap-2 px-4 py-2.5">
                <AlertCircle size={24} className="shrink-0 text-foreground" />
                <h2 className="text-body font-semibold tracking-[-0.24px] text-foreground">
                    {t('mypage.subscription.notice.title')}
                </h2>
            </div>
            <ul className="flex flex-col">
                {items.map(text => (
                    <li key={text} className="flex items-start gap-2 px-4 py-[3px]">
                        <span aria-hidden className="text-body font-semibold leading-[1.3] text-placeholder">
                            •
                        </span>
                        <span className="flex-1 whitespace-pre-line text-caption font-medium leading-[1.4] tracking-[-0.195px] text-muted-foreground">
                            {text}
                        </span>
                    </li>
                ))}
            </ul>
        </section>
    );
};
