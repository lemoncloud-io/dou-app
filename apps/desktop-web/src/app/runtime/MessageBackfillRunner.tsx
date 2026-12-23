import { runtime } from '@chatic/runtime-react';

import { useBackfillRooms } from './useBackfillRooms';
import { usePageVisible } from './usePageVisible';

export const MessageBackfillRunner = (): null => {
    runtime.data.useBackfill({ channels: useBackfillRooms(), isForeground: usePageVisible() });
    return null;
};
