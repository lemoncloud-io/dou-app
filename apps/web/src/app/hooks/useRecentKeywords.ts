import { useMemo } from 'react';

import { runtime } from '@chatic/runtime-react';

import { MAX_RECENT_SEARCHES } from '../stores/preferenceKeys';
import { normalizeRecentSearches } from '../stores/preferenceParsers';

export type RecentKeywordsKey = 'ui.recentSearches' | 'ui.recentMiniAppSearches';

export const recentKeywords = (key: RecentKeywordsKey) => {
    const current = (): string[] => normalizeRecentSearches(runtime.settings.get(key));
    const write = (next: string[]): void => {
        runtime.settings.set(key, next, { lane: 'local' });
    };
    return {
        add: (keyword: string): void => {
            const trimmed = keyword.trim();
            if (!trimmed) return;
            const others = current().filter(existing => existing.toLowerCase() !== trimmed.toLowerCase());
            write([trimmed, ...others].slice(0, MAX_RECENT_SEARCHES));
        },
        remove: (keyword: string): void => write(current().filter(existing => existing !== keyword)),
        clear: (): void => write([]),
    };
};

export const useRecentKeywords = (key: RecentKeywordsKey) => {
    const raw = runtime.settings.useConfigValue<string[]>(key);
    const actions = useMemo(() => recentKeywords(key), [key]);
    return { keywords: normalizeRecentSearches(raw ?? []), ...actions };
};
