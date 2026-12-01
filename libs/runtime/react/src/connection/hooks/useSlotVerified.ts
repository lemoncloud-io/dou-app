import { useSyncExternalStore } from 'react';

import type { SlotKey } from '@chatic/runtime/api';

import { readConnection, subscribeConnection } from '@chatic/runtime/api';

export const useSlotVerified = (slot: SlotKey): boolean => {
    const read = () => readConnection().verifiedSlots.includes(slot);
    return useSyncExternalStore(subscribeConnection, read, read);
};
