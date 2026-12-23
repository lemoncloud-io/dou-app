import { useCallback, useEffect, useState } from 'react';

import type { CloudCredentialPolicy } from '@chatic/runtime/api';

import { useRuntimeEngine } from '../../../boot/hooks/useRuntimeEngine';

export type { CloudCredentialPolicy } from '@chatic/runtime/api';

export const useCloudCredentialGuard = (policy: CloudCredentialPolicy = {}): { check: () => Promise<void> } => {
    const engineOf = useRuntimeEngine();
    const [guard] = useState(() => engineOf().cloudCredentialGuard(policy));
    useEffect(() => guard.setPolicy(policy));

    const { enabled, marginMs, checkOnVisible } = policy;
    useEffect(() => guard.start(), [guard, enabled, marginMs, checkOnVisible]);

    const check = useCallback(() => guard.check(), [guard]);
    return { check };
};
