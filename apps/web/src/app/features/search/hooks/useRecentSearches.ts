import { useRecentKeywords } from '../../../hooks/useRecentKeywords';

export const useRecentSearches = () => {
    const { keywords, add, remove, clear } = useRecentKeywords('ui.recentSearches');
    return {
        recentSearches: keywords,
        addRecentSearch: add,
        removeRecentSearch: remove,
        clearRecentSearches: clear,
    };
};
