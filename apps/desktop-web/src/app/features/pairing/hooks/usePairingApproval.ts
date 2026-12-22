import { useRef, useState, useSyncExternalStore } from 'react';

import { createPairingApproval, type PairingDecision } from '@chatic/feature-pairing';
import { runtime } from '@chatic/runtime-react';

export const usePairingApproval = ({ onDecided }: { onDecided: (decision: PairingDecision) => void }) => {
    const { pairing } = runtime.data.useRuntimeRepositories();
    const latest = useRef({ pairing, onDecided });
    latest.current = { pairing, onDecided };
    const [approval] = useState(() =>
        createPairingApproval({
            repository: () => latest.current.pairing,
            classifyError: (operation, error) => runtime.session.classifyPairingError(operation, error),
            refusedCloudIds: error => runtime.session.refusedCloudIdsOf(error),
            onDecided: decision => latest.current.onDecided(decision),
        })
    );
    const snapshot = useSyncExternalStore(approval.subscribe, approval.getState);
    return {
        ...snapshot,
        setCode: approval.setCode,
        approve: approval.approve,
        deny: approval.deny,
        retry: approval.retry,
        reset: approval.reset,
    };
};
