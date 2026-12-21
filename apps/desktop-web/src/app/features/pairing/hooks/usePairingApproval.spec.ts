import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
    checkPairing: vi.fn(),
    approvePairing: vi.fn(),
    denyPairing: vi.fn(),
    classify: vi.fn((_op: string, _e: unknown) => 'notFound'),
}));

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        data: {
            useRuntimeRepositories: () => ({
                pairing: {
                    checkPairing: env.checkPairing,
                    approvePairing: env.approvePairing,
                    denyPairing: env.denyPairing,
                },
            }),
        },
        session: { classifyPairingError: (op: string, e: unknown) => env.classify(op, e) },
    })
);

import { usePairingApproval } from './usePairingApproval';

const CHECK = { pairingId: 'p-1', purpose: 'web', deviceId: 'd-1', client: { name: 'Chrome · macOS' }, expiredAt: 1 };
const OTHER = { ...CHECK, pairingId: 'p-2' };

const deferred = <T>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(r => (resolve = r));
    return { promise, resolve };
};

const onDecided = vi.fn();

const mount = () => renderHook(() => usePairingApproval({ onDecided }));

type Result = { current: ReturnType<typeof usePairingApproval> };

const type = async (result: Result, text: string) => {
    await act(async () => {
        result.current.setCode(text);
    });
};

const confirmed = async (result: Result) => {
    await type(result, '07344168');
    expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });
};

describe('usePairingApproval (desktop-web)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        env.classify.mockImplementation(() => 'notFound');
        env.checkPairing.mockResolvedValue(CHECK);
        env.approvePairing.mockResolvedValue({ pairingId: 'p-1', status: 'approved' });
        env.denyPairing.mockResolvedValue({ pairingId: 'p-1', status: 'denied' });
    });

    describe('looking a code up', () => {
        it('keeps digits only and looks the code up once it has eight', async () => {
            const { result } = mount();

            await type(result, '0734-41');
            expect(result.current.code).toBe('073441');
            expect(env.checkPairing).not.toHaveBeenCalled();

            await type(result, ' 0734-4168 99');
            expect(result.current.code).toBe('07344168');
            expect(env.checkPairing).toHaveBeenCalledWith('07344168');
            expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });
        });

        it('goes back to the input step and drops the error when the code is cut short', async () => {
            const { result } = mount();
            await confirmed(result);
            env.denyPairing.mockRejectedValueOnce(new Error('409'));
            await act(async () => {
                await result.current.deny();
            });
            expect(result.current.error).toBe('notFound');
            expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });

            await type(result, '0734416');

            expect(result.current.state).toEqual({ step: 'input' });
            expect(result.current.error).toBeNull();
        });

        it('shows the remembered answer, without a second lookup, when an answered code is typed back', async () => {
            const { result } = mount();
            await confirmed(result);

            await type(result, '0734416');
            await type(result, '07344168');

            expect(env.checkPairing).toHaveBeenCalledTimes(1);
            expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });
        });

        it('remembers a classified lookup error the same way', async () => {
            env.checkPairing.mockRejectedValueOnce(new Error('404'));
            const { result } = mount();

            await type(result, '07344168');
            await type(result, '0734416');
            await type(result, '07344168');

            expect(env.checkPairing).toHaveBeenCalledTimes(1);
            expect(result.current.error).toBe('notFound');
            expect(result.current.state).toEqual({ step: 'input' });
        });

        it('looks a code up again after an unknown failure instead of remembering it', async () => {
            env.checkPairing.mockRejectedValueOnce(new Error('Network Error'));
            env.classify.mockImplementationOnce(() => 'unknown');
            const { result } = mount();

            await type(result, '07344168');
            expect(result.current.error).toBe('unknown');
            await type(result, '0734416');
            await type(result, '07344168');

            expect(env.checkPairing).toHaveBeenCalledTimes(2);
            expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });
        });

        it('keeps a late answer for a code no longer in the field off the screen, but remembers it', async () => {
            const late = deferred<typeof CHECK>();
            env.checkPairing.mockReturnValueOnce(late.promise);
            const { result } = mount();

            await type(result, '07344168');
            expect(result.current.state).toEqual({ step: 'checking' });
            await type(result, '0734416');
            await act(async () => {
                late.resolve(CHECK);
                await late.promise;
            });

            expect(result.current.state).toEqual({ step: 'input' });

            await type(result, '07344168');
            expect(env.checkPairing).toHaveBeenCalledTimes(1);
            expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });
        });

        it('shows only the answer for the code now in the field when two lookups overlap', async () => {
            const first = deferred<typeof CHECK>();
            env.checkPairing.mockReturnValueOnce(first.promise).mockResolvedValueOnce(OTHER);
            const { result } = mount();

            await type(result, '07344168');
            await type(result, '12345678');
            await act(async () => {
                first.resolve(CHECK);
                await first.promise;
            });

            expect(result.current.state).toEqual({ step: 'confirm', check: OTHER });
        });

        it('offers no retry and keeps no refused clouds', () => {
            const { result } = mount();

            expect('retry' in result.current).toBe(false);
            expect('refusedIds' in result.current).toBe(false);
        });
    });

    describe('deciding', () => {
        it('approves the chosen target, hands the outcome to the caller and stays on the deciding step', async () => {
            const { result } = mount();
            await confirmed(result);

            await act(async () => {
                await result.current.approve({ type: 'cloud', cloudId: '1000002' });
            });

            expect(env.approvePairing).toHaveBeenCalledWith('p-1', { type: 'cloud', cloudId: '1000002' });
            expect(onDecided).toHaveBeenCalledWith('approved');
            expect(result.current.state).toEqual({ step: 'deciding', check: CHECK });
        });

        it('declines and hands the outcome to the caller', async () => {
            const { result } = mount();
            await confirmed(result);

            await act(async () => {
                await result.current.deny();
            });

            expect(env.denyPairing).toHaveBeenCalledWith('p-1');
            expect(onDecided).toHaveBeenCalledWith('denied');
            expect(result.current.state).toEqual({ step: 'deciding', check: CHECK });
        });

        it('goes back to the confirm step with the error, telling the caller nothing', async () => {
            env.approvePairing.mockRejectedValueOnce(new Error('403'));
            const { result } = mount();
            await confirmed(result);
            env.classify.mockImplementation(() => 'targetRefused');

            await act(async () => {
                await result.current.approve({ type: 'cloud', cloudId: 'b' });
            });

            expect(env.classify).toHaveBeenLastCalledWith('approve', expect.any(Error));
            expect(result.current.error).toBe('targetRefused');
            expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });
            expect(onDecided).not.toHaveBeenCalled();
        });

        it('does nothing outside the confirm step', async () => {
            const { result } = mount();

            await act(async () => {
                await result.current.deny();
            });

            expect(env.denyPairing).not.toHaveBeenCalled();
            expect(onDecided).not.toHaveBeenCalled();
        });
    });

    it('clears the field on reset but still remembers the answers it had', async () => {
        const { result } = mount();
        await confirmed(result);

        await act(async () => {
            result.current.reset();
        });
        expect(result.current.code).toBe('');
        expect(result.current.state).toEqual({ step: 'input' });

        await type(result, '07344168');
        expect(env.checkPairing).toHaveBeenCalledTimes(1);
        expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });
    });
});
