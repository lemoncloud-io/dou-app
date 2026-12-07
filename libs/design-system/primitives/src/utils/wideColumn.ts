import * as React from 'react';

export const WIDE_COLUMN_ATTRIBUTE = 'data-wide-column';

export const WIDE_COLUMN_QUERY = '(min-width: 601px)';

const hasWideColumnHost = (): boolean =>
    typeof document !== 'undefined' && document.documentElement.hasAttribute(WIDE_COLUMN_ATTRIBUTE);

const matchesWideQuery = (): boolean =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(WIDE_COLUMN_QUERY).matches;

export const isWideColumn = (): boolean => hasWideColumnHost() && matchesWideQuery();

const subscribe = (onChange: () => void): (() => void) => {
    if (!hasWideColumnHost() || typeof window.matchMedia !== 'function') return () => undefined;
    const query = window.matchMedia(WIDE_COLUMN_QUERY);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
};

const serverSnapshot = (): boolean => false;

export const useWideColumn = (): boolean => React.useSyncExternalStore(subscribe, isWideColumn, serverSnapshot);
