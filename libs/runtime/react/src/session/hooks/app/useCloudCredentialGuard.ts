import { useCallback, useEffect, useState } from 'react';

import type { CloudCredentialPolicy } from '@chatic/runtime/api';

import { runtimeEngine } from '@chatic/runtime/api';

export type { CloudCredentialPolicy } from '@chatic/runtime/api';

export const useCloudCredentialGuard = (policy: CloudCredentialPolicy = {}): { check: () => Promise<void> } => {
    const [guard] = useState(() => runtimeEngine().cloudCredentialGuard(policy));
    useEffect(() => guard.setPolicy(policy));

    const { enabled, marginMs, checkOnVisible } = policy;
    useEffect(() => guard.start(), [guard, enabled, marginMs, checkOnVisible]);

    const check = useCallback(() => guard.check(), [guard]);
    return { check };
};
