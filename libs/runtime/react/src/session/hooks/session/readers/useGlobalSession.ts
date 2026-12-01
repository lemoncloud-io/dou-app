import { useSyncExternalStore } from 'react';
import { getGlobalSessionContext, subscribeSession } from '@chatic/runtime/api';

export const useGlobalSession = () =>
    useSyncExternalStore(subscribeSession, getGlobalSessionContext, getGlobalSessionContext);
