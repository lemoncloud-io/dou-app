import { useCallback, useRef, useState } from 'react';

import { runtime } from '@chatic/runtime-react';

import { PAIRING_CODE_LENGTH, normalizePairingCode } from '../utils/pairingCode';
import type { PairingCheck, PairingTarget } from '../utils/types';

export type PairingApprovalError = ReturnType<typeof runtime.session.classifyPairingError>;

export type PairingApprovalStep =
    | { step: 'input' }
    | { step: 'checking' }
    | { step: 'confirm'; check: PairingCheck }
    | { step: 'deciding'; check: PairingCheck };

export type PairingDecision = 'approved' | 'denied';

export const usePairingApproval = ({ onDecided }: { onDecided: (decision: PairingDecision) => void }) => {
    const { pairing } = runtime.data.useRuntimeRepositories();
    const [code, setCodeState] = useState('');
    const [state, setState] = useState<PairingApprovalStep>({ step: 'input' });
    const [error, setError] = useState<PairingApprovalError | null>(null);
    const [refusedIds, setRefusedIds] = useState<string[]>([]);
    const lastLookedUp = useRef<string | null>(null);
    const latestLookup = useRef(0);

    const lookUp = useCallback(
        async (digits: string) => {
            const lookup = ++latestLookup.current;
            lastLookedUp.current = digits;
            setError(null);
            setRefusedIds([]);
            setState({ step: 'checking' });
            try {
                const check = await pairing.checkPairing(digits);
                if (lookup !== latestLookup.current) return;
                setState({ step: 'confirm', check });
            } catch (e) {
                if (lookup !== latestLookup.current) return;
                setError(runtime.session.classifyPairingError('check', e));
                setState({ step: 'input' });
            }
        },
        [pairing]
    );

    const setCode = useCallback(
        (raw: string) => {
            const digits = normalizePairingCode(raw);
            setCodeState(digits);
            if (digits.length < PAIRING_CODE_LENGTH) {
                latestLookup.current += 1;
                lastLookedUp.current = null;
                setError(null);
                setState({ step: 'input' });
                return;
            }
            if (digits !== lastLookedUp.current) void lookUp(digits);
        },
        [lookUp]
    );

    const decide = useCallback(
        async (decision: { target: PairingTarget } | 'deny') => {
            if (state.step !== 'confirm') return;
            const { check } = state;
            setError(null);
            setState({ step: 'deciding', check });
            try {
                if (decision === 'deny') await pairing.denyPairing(check.pairingId);
                else await pairing.approvePairing(check.pairingId, decision.target);
            } catch (e) {
                const classified = runtime.session.classifyPairingError(decision === 'deny' ? 'deny' : 'approve', e);
                setError(classified);
                if (classified === 'targetRefused') {
                    const refused = runtime.session.refusedCloudIdsOf(e);
                    setRefusedIds(previous => [...new Set([...previous, ...refused])]);
                }
                setState({ step: 'confirm', check });
                return;
            }
            onDecided(decision === 'deny' ? 'denied' : 'approved');
        },
        [pairing, state, onDecided]
    );

    const retry = useCallback(() => {
        if (code.length === PAIRING_CODE_LENGTH) void lookUp(code);
    }, [code, lookUp]);

    const reset = useCallback(() => {
        latestLookup.current += 1;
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
        approve: (target: PairingTarget) => decide({ target }),
        deny: () => decide('deny'),
        retry,
        reset,
    };
};
