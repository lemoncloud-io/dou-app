import { useState, useSyncExternalStore } from 'react';

import { runtime } from '@chatic/runtime-react';

import { useOnBackgroundStatusChanged } from '../bridge';
import { useSyncedRooms } from './useSyncedRooms';

const subscribeVisibility = (onChange: () => void): (() => void) => {
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
};

const isPageVisible = (): boolean => document.visibilityState === 'visible';

export const MessageBackfillRunner = (): null => {
    const isVisible = useSyncExternalStore(subscribeVisibility, isPageVisible);
    const [isAppInFront, setIsAppInFront] = useState(true);
    useOnBackgroundStatusChanged(message => setIsAppInFront(message.data.isForeground));
    runtime.data.useBackfill({ channels: useSyncedRooms(), isForeground: isVisible && isAppInFront });
    return null;
};
