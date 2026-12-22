import { act, renderHook } from '@testing-library/react';

import { usePairingApproval } from './usePairingApproval';

const checkPairing = jest.fn();
const approvePairing = jest.fn();

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: { useRuntimeRepositories: () => ({ pairing: { checkPairing, approvePairing, denyPairing: jest.fn() } }) },
        session: { classifyPairingError: () => 'unknown', refusedCloudIdsOf: () => [] },
    })
);

const CHECK = { pairingId: 'p-1', purpose: 'web', deviceId: 'd-1', client: {}, expiredAt: 1 };

describe('usePairingApproval (web)', () => {
    it('drives the shared approval flow and hands the decision to the latest screen callback', async () => {
        checkPairing.mockResolvedValue(CHECK);
        approvePairing.mockResolvedValue({ pairingId: 'p-1', status: 'approved' });
        const first = jest.fn();
        const latest = jest.fn();
        const { result, rerender } = renderHook(({ onDecided }) => usePairingApproval({ onDecided }), {
            initialProps: { onDecided: first },
        });

        await act(async () => {
            result.current.setCode('0734-4168');
        });
        expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });

        rerender({ onDecided: latest });
        await act(async () => {
            await result.current.approve({ type: 'relay' });
        });

        expect(approvePairing).toHaveBeenCalledWith('p-1', { type: 'relay' });
        expect(first).not.toHaveBeenCalled();
        expect(latest).toHaveBeenCalledWith('approved');
        expect(result.current.state).toEqual({ step: 'deciding', check: CHECK });
    });
});
