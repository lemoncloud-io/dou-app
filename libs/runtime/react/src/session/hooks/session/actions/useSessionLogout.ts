import { useCallback } from 'react';

import type { LogoutOptions } from '@chatic/runtime/api';

import { logoutSession } from '@chatic/runtime/api';

export const useSessionLogout = () => useCallback((options?: LogoutOptions) => logoutSession(options), []);
