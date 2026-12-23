import { useCallback, useEffect, useState } from 'react';

import type { SessionStalenessPolicy } from '@chatic/runtime/api';

import { useRuntimeEngine } from '../../../boot/hooks/useRuntimeEngine';

export type { SessionStalenessPolicy } from '@chatic/runtime/api';

export const useSessionStalenessGuard = (policy: SessionStalenessPolicy = {}): { check: () => Promise<void> } => {
    const engineOf = useRuntimeEngine();
    const [guard] = useState(() => engineOf().relayCredentialGuard(policy));
    useEffect(() => guard.setPolicy(policy));

    const { enabled, intervalMs, checkOnVisible, checkOnRelayVerified } = policy;
    useEffect(() => guard.start(), [guard, enabled, intervalMs, checkOnVisible, checkOnRelayVerified]);

    const check = useCallback(() => guard.check(), [guard]);
    return { check };
};
