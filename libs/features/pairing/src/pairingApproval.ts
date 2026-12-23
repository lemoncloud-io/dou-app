import type { PairingApproveTarget, PairingCheckView } from '@chatic/http';
import type { PairingApprovalError } from '@chatic/runtime/api/session';

import { PAIRING_CODE_LENGTH, normalizePairingCode } from './pairingCode';

export type { PairingApprovalError };

export type PairingApprovalStep =
    | { step: 'input' }
    | { step: 'checking' }
    | { step: 'confirm'; check: PairingCheckView }
    | { step: 'deciding'; check: PairingCheckView };

export type PairingDecision = 'approved' | 'denied';

export interface PairingApprovalState {
    code: string;
    state: PairingApprovalStep;
    error: PairingApprovalError | null;
    refusedIds: string[];
}

export interface PairingApprovalRepository {
    checkPairing(code: string): Promise<PairingCheckView>;
    approvePairing(pairingId: string, target: PairingApproveTarget): Promise<unknown>;
    denyPairing(pairingId: string): Promise<unknown>;
}

export interface PairingApprovalOptions {
    repository: () => PairingApprovalRepository;
    classifyError: (operation: 'check' | 'approve' | 'deny', error: unknown) => PairingApprovalError;
    refusedCloudIds: (error: unknown) => string[];
    onDecided: (decision: PairingDecision) => void;
}

export interface PairingApproval {
    getState: () => PairingApprovalState;
    subscribe: (listener: () => void) => () => void;
    setCode: (raw: string) => void;
    approve: (target: PairingApproveTarget) => Promise<void>;
    deny: () => Promise<void>;
    retry: () => void;
    reset: () => void;
}

const INITIAL: PairingApprovalState = { code: '', state: { step: 'input' }, error: null, refusedIds: [] };

export const createPairingApproval = ({
    repository,
    classifyError,
    refusedCloudIds,
    onDecided,
}: PairingApprovalOptions): PairingApproval => {
    let current = INITIAL;
    let lastLookedUp: string | null = null;
    let latestLookup = 0;
    const listeners = new Set<() => void>();

    const update = (next: Partial<PairingApprovalState>) => {
        current = { ...current, ...next };
        listeners.forEach(listener => listener());
    };

    const lookUp = async (digits: string) => {
        const lookup = ++latestLookup;
        lastLookedUp = digits;
        update({ error: null, refusedIds: [], state: { step: 'checking' } });
        try {
            const check = await repository().checkPairing(digits);
            if (lookup !== latestLookup) return;
            update({ state: { step: 'confirm', check } });
        } catch (e) {
            if (lookup !== latestLookup) return;
            update({ error: classifyError('check', e), state: { step: 'input' } });
        }
    };

    const setCode = (raw: string) => {
        const digits = normalizePairingCode(raw);
        if (digits.length < PAIRING_CODE_LENGTH) {
            latestLookup += 1;
            lastLookedUp = null;
            update({ code: digits, error: null, state: { step: 'input' } });
            return;
        }
        update({ code: digits });
        if (digits !== lastLookedUp) void lookUp(digits);
    };

    const decide = async (decision: { target: PairingApproveTarget } | 'deny') => {
        const { state } = current;
        if (state.step !== 'confirm') return;
        const { check } = state;
        const started = latestLookup;
        update({ error: null, state: { step: 'deciding', check } });
        try {
            if (decision === 'deny') await repository().denyPairing(check.pairingId);
            else await repository().approvePairing(check.pairingId, decision.target);
        } catch (e) {
            if (started !== latestLookup) return;
            const error = classifyError(decision === 'deny' ? 'deny' : 'approve', e);
            const refusedIds =
                error === 'targetRefused'
                    ? [...new Set([...current.refusedIds, ...refusedCloudIds(e)])]
                    : current.refusedIds;
            update({ error, refusedIds, state: { step: 'confirm', check } });
            return;
        }
        if (started !== latestLookup) return;
        onDecided(decision === 'deny' ? 'denied' : 'approved');
    };

    return {
        getState: () => current,
        subscribe: listener => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        setCode,
        approve: target => decide({ target }),
        deny: () => decide('deny'),
        retry: () => {
            if (current.code.length === PAIRING_CODE_LENGTH) void lookUp(current.code);
        },
        reset: () => {
            latestLookup += 1;
            lastLookedUp = null;
            update(INITIAL);
        },
    };
};
