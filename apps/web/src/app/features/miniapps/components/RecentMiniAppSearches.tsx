import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

import { cn } from '@chatic/design-system-primitives';

import { ENTER } from './motion';

interface RecentProps {
    keywords: string[];
    onSelect: (keyword: string) => void;
    onRemove: (keyword: string) => void;
    onClearAll: () => void;
}

export const RecentMiniAppSearches = ({ keywords, onSelect, onRemove, onClearAll }: RecentProps) => {
    const { t } = useTranslation();
    if (keywords.length === 0) return null;
    return (
        <section aria-label={t('miniApps.search.recent')} className={ENTER}>
            <div className="flex items-center justify-between pl-4 pr-1 pt-2">
                <h2 className="text-body font-semibold text-foreground">{t('miniApps.search.recent')}</h2>
                <button type="button" onClick={onClearAll} className="px-3 py-2 text-caption text-muted-foreground">
                    {t('miniApps.search.clearAll')}
                </button>
            </div>
            <ul>
                {keywords.map(keyword => (
                    <li key={keyword} className="flex items-center">
                        <button
                            type="button"
                            onClick={() => onSelect(keyword)}
                            className={cn(
                                'min-w-0 flex-1 truncate py-2.5 pl-4 text-left text-body text-foreground',
                                'active:bg-muted'
                            )}
                        >
                            {keyword}
                        </button>
                        <button
                            type="button"
                            aria-label={t('miniApps.search.remove', { keyword })}
                            onClick={() => onRemove(keyword)}
                            className="flex size-11 shrink-0 items-center justify-center text-foreground"
                        >
                            <X className="size-[18px]" />
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
};
