import { act, renderHook } from '@testing-library/react';

import { usePairingApproval } from './usePairingApproval';

const checkPairing = jest.fn();
const denyPairing = jest.fn();
const classify = jest.fn((_op: string, _e: unknown) => 'notFound');

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: { useRuntimeRepositories: () => ({ pairing: { checkPairing, denyPairing } }) },
        session: {
            classifyPairingError: (op: string, e: unknown) => classify(op, e),
            refusedCloudIdsOf: () => [],
        },
    })
);

const onDecided = jest.fn();

const CHECK = { pairingId: 'p-1', purpose: 'web', deviceId: 'd-1', client: { name: 'Chrome · macOS' }, expiredAt: 1 };
const OTHER = { ...CHECK, pairingId: 'p-2' };

const deferred = <T>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(r => (resolve = r));
    return { promise, resolve };
};

type Result = { current: ReturnType<typeof usePairingApproval> };

const type = async (result: Result, text: string) => {
    await act(async () => {
        result.current.setCode(text);
    });
};

beforeEach(() => {
    jest.clearAllMocks();
    classify.mockImplementation(() => 'notFound');
    checkPairing.mockResolvedValue(CHECK);
    denyPairing.mockResolvedValue({ pairingId: 'p-1', status: 'denied' });
});

describe('usePairingApproval (web) lookups', () => {
    it('goes back to the input step and drops the error when the code is cut short', async () => {
        const { result } = renderHook(() => usePairingApproval({ onDecided }));
        await type(result, '07344168');
        denyPairing.mockRejectedValueOnce(new Error('409'));
        await act(async () => {
            await result.current.deny();
        });
        expect(result.current.error).toBe('notFound');
        expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });

        await type(result, '0734416');

        expect(result.current.code).toBe('0734416');
        expect(result.current.state).toEqual({ step: 'input' });
        expect(result.current.error).toBeNull();
    });

    it('looks an answered code up again when it is typed back after an edit', async () => {
        const { result } = renderHook(() => usePairingApproval({ onDecided }));

        await type(result, '07344168');
        await type(result, '0734416');
        await type(result, '07344168');

        expect(checkPairing).toHaveBeenCalledTimes(2);
        expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });
    });

    it('looks the same code up again after a reset', async () => {
        const { result } = renderHook(() => usePairingApproval({ onDecided }));
        await type(result, '07344168');

        await act(async () => {
            result.current.reset();
        });
        expect(result.current.code).toBe('');
        expect(result.current.state).toEqual({ step: 'input' });

        await type(result, '07344168');
        expect(checkPairing).toHaveBeenCalledTimes(2);
    });

    it('keeps a late answer for a code no longer in the field off the screen', async () => {
        const late = deferred<typeof CHECK>();
        checkPairing.mockReturnValueOnce(late.promise);
        const { result } = renderHook(() => usePairingApproval({ onDecided }));

        await type(result, '07344168');
        expect(result.current.state).toEqual({ step: 'checking' });
        await type(result, '0734416');
        await act(async () => {
            late.resolve(CHECK);
            await late.promise;
        });

        expect(result.current.code).toBe('0734416');
        expect(result.current.state).toEqual({ step: 'input' });
    });

    it('keeps an answer that arrives after a reset off the screen', async () => {
        const late = deferred<typeof CHECK>();
        checkPairing.mockReturnValueOnce(late.promise);
        const { result } = renderHook(() => usePairingApproval({ onDecided }));

        await type(result, '07344168');
        await act(async () => {
            result.current.reset();
        });
        await act(async () => {
            late.resolve(CHECK);
            await late.promise;
        });

        expect(result.current.state).toEqual({ step: 'input' });
    });

    it('shows only the answer for the code now in the field when two lookups overlap', async () => {
        const first = deferred<typeof CHECK>();
        checkPairing.mockReturnValueOnce(first.promise).mockResolvedValueOnce(OTHER);
        const { result } = renderHook(() => usePairingApproval({ onDecided }));

        await type(result, '07344168');
        await type(result, '12345678');
        expect(result.current.state).toEqual({ step: 'confirm', check: OTHER });
        await act(async () => {
            first.resolve(CHECK);
            await first.promise;
        });

        expect(result.current.code).toBe('12345678');
        expect(result.current.state).toEqual({ step: 'confirm', check: OTHER });
    });

    it('does nothing on retry while the code is short', async () => {
        const { result } = renderHook(() => usePairingApproval({ onDecided }));
        await type(result, '0734');

        await act(async () => {
            result.current.retry();
        });

        expect(checkPairing).not.toHaveBeenCalled();
    });
});
