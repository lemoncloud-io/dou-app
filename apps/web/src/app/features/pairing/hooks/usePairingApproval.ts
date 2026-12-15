import { useCallback, useRef, useState } from 'react';

import { runtime } from '@chatic/runtime-react';
import type { PairingApproveTarget, PairingCheckView } from '@chatic/http';

export type PairingApprovalStep =
    | { step: 'input' }
    | { step: 'checking' }
    | { step: 'confirm'; check: PairingCheckView }
    | { step: 'deciding'; check: PairingCheckView }
    | { step: 'approved' }
    | { step: 'denied' };

const PAIRING_CODE_LENGTH = 8;

export const usePairingApproval = () => {
    const { pairing } = runtime.data.useRuntimeRepositories();
    const [code, setCodeState] = useState('');
    const [state, setState] = useState<PairingApprovalStep>({ step: 'input' });
    const [error, setError] = useState<runtime.session.PairingApprovalError | null>(null);
    const [refusedIds, setRefusedIds] = useState<string[]>([]);
    const lastLookedUp = useRef<string | null>(null);

    const lookUp = useCallback(
        async (digits: string) => {
            lastLookedUp.current = digits;
            setError(null);
            setRefusedIds([]);
            setState({ step: 'checking' });
            try {
                setState({ step: 'confirm', check: await pairing.checkPairing(digits) });
            } catch (e) {
                setError(runtime.session.classifyPairingError('check', e));
                setState({ step: 'input' });
            }
        },
        [pairing]
    );

    const setCode = useCallback(
        (raw: string) => {
            const digits = raw.replace(/\D/g, '').slice(0, PAIRING_CODE_LENGTH);
            setCodeState(digits);
            if (digits.length < PAIRING_CODE_LENGTH) {
                lastLookedUp.current = null;
                setError(null);
                return;
            }
            if (digits !== lastLookedUp.current) void lookUp(digits);
        },
        [lookUp]
    );

    const decide = useCallback(
        async (decision: { target: PairingApproveTarget } | 'deny') => {
            if (state.step !== 'confirm') return;
            const { check } = state;
            setError(null);
            setState({ step: 'deciding', check });
            try {
                if (decision === 'deny') {
                    await pairing.denyPairing(check.pairingId);
                    setState({ step: 'denied' });
                } else {
                    await pairing.approvePairing(check.pairingId, decision.target);
                    setState({ step: 'approved' });
                }
            } catch (e) {
                const classified = runtime.session.classifyPairingError(decision === 'deny' ? 'deny' : 'approve', e);
                setError(classified);
                if (classified === 'targetRefused') {
                    const refused = runtime.session.refusedCloudIdsOf(e);
                    setRefusedIds(previous => [...new Set([...previous, ...refused])]);
                }
                setState({ step: 'confirm', check });
            }
        },
        [pairing, state]
    );

    const retry = useCallback(() => {
        if (code.length === PAIRING_CODE_LENGTH) void lookUp(code);
    }, [code, lookUp]);

    const reset = useCallback(() => {
        lastLookedUp.current = null;
        setCodeState('');
        setError(null);
        setRefusedIds([]);
        setState({ step: 'input' });
    }, []);

    return {
        code,
        setCode,
        state,
        error,
        refusedIds,
        approve: (target: PairingApproveTarget) => decide({ target }),
        deny: () => decide('deny'),
        retry,
        reset,
    };
};
