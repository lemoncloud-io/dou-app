import { useSyncExternalStore } from 'react';

import { getRelaySessionUser, subscribeSession } from '@chatic/runtime/api';

export const useRelaySessionUser = () =>
    useSyncExternalStore(subscribeSession, getRelaySessionUser, getRelaySessionUser);
