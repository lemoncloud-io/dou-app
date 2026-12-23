import { useSyncExternalStore } from 'react';

const subscribe = (onChange: () => void): (() => void) => {
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
};

const isVisible = (): boolean => document.visibilityState === 'visible';

export const usePageVisible = (): boolean => useSyncExternalStore(subscribe, isVisible);
