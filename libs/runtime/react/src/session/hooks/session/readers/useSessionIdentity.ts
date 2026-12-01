import { useSyncExternalStore } from 'react';

import { getIdentityContext, subscribeSession } from '@chatic/runtime/api';

export const useSessionIdentity = () => useSyncExternalStore(subscribeSession, getIdentityContext, getIdentityContext);
