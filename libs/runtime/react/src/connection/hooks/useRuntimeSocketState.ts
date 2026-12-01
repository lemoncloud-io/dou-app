import { useSyncExternalStore } from 'react';

import type { SocketState } from '@chatic/runtime/api';

import { readConnection, subscribeConnection } from '@chatic/runtime/api';

const readActive = (): SocketState => readConnection().active;

export const useRuntimeSocketState = (): SocketState =>
    useSyncExternalStore(subscribeConnection, readActive, readActive);
