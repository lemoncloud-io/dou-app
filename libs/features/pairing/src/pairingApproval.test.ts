import { createPairingApproval, type PairingApprovalError } from './pairingApproval';

const checkPairing = jest.fn();
const approvePairing = jest.fn();
const denyPairing = jest.fn();
const classify = jest.fn((_op: string, _e: unknown): PairingApprovalError => 'notFound');
const refusedIds = jest.fn((_e: unknown): string[] => []);

const onDecided = jest.fn();

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const act = async (run: () => unknown) => {
    await run();
    await flush();
};

const start = () => {
    const approval = createPairingApproval({
        repository: () => ({ checkPairing, approvePairing, denyPairing }),
        classifyError: (operation, error) => classify(operation, error),
        refusedCloudIds: (error: unknown) => refusedIds(error),
        onDecided,
    });
    return {
        result: {
            get current() {
                return { ...approval, ...approval.getState() };
            },
        },
    };
};

const CHECK = { pairingId: 'p-1', purpose: 'web', deviceId: 'd-1', client: { name: 'Chrome · macOS' }, expiredAt: 1 };

beforeEach(() => {
    jest.clearAllMocks();
    checkPairing.mockResolvedValue(CHECK);
    approvePairing.mockResolvedValue({ pairingId: 'p-1', status: 'approved' });
    denyPairing.mockResolvedValue({ pairingId: 'p-1', status: 'denied' });
});

const type = async (result: { current: ReturnType<typeof start>['result']['current'] }, text: string) => {
    await act(async () => {
        result.current.setCode(text);
    });
};

describe('createPairingApproval', () => {
    it('keeps digits only and looks the code up once it has eight', async () => {
        const { result } = start();

        await type(result, '0734-41');
        expect(result.current.code).toBe('073441');
        expect(checkPairing).not.toHaveBeenCalled();

        await type(result, ' 0734-4168 99');
        expect(result.current.code).toBe('07344168');
        expect(checkPairing).toHaveBeenCalledWith('07344168');
        expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });
    });

    it('does not look the same code up twice', async () => {
        checkPairing.mockRejectedValueOnce(new Error('404'));
        const { result } = start();

        await type(result, '07344168');
        await type(result, '0734-4168');

        expect(checkPairing).toHaveBeenCalledTimes(1);
        expect(result.current.error).toBe('notFound');
    });

    it('looks again after the code was edited', async () => {
        checkPairing.mockRejectedValueOnce(new Error('404'));
        const { result } = start();

        await type(result, '07344168');
        await type(result, '0734416');
        await type(result, '07344168');

        expect(checkPairing).toHaveBeenCalledTimes(2);
    });

    it('approves for the chosen target', async () => {
        const { result } = start();
        await type(result, '07344168');

        await act(async () => {
            await result.current.approve({ type: 'cloud', cloudId: '1000002' });
        });

        expect(approvePairing).toHaveBeenCalledWith('p-1', { type: 'cloud', cloudId: '1000002' });
        expect(onDecided).toHaveBeenCalledWith('approved');
        expect(result.current.state).toEqual({ step: 'deciding', check: CHECK });
    });

    it('approves the account and its clouds in one call', async () => {
        const { result } = start();
        await type(result, '07344168');
        const targets = [{ type: 'relay' as const }, { type: 'cloud' as const, cloudId: '1000002' }];

        await act(async () => {
            await result.current.approve(targets);
        });

        expect(approvePairing).toHaveBeenCalledTimes(1);
        expect(approvePairing).toHaveBeenCalledWith('p-1', targets);
        expect(onDecided).toHaveBeenCalledWith('approved');
        expect(result.current.state).toEqual({ step: 'deciding', check: CHECK });
    });

    it('stays on the confirm step with the approve error', async () => {
        approvePairing.mockRejectedValueOnce(new Error('409'));
        classify.mockReturnValueOnce('alreadyHandled');
        const { result } = start();
        await type(result, '07344168');

        await act(async () => {
            await result.current.approve({ type: 'relay' });
        });

        expect(classify).toHaveBeenLastCalledWith('approve', expect.any(Error));
        expect(result.current.error).toBe('alreadyHandled');
        expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });
    });

    it('keeps the refused clouds of a 403 and adds to them on the next one', async () => {
        const { result } = start();
        await type(result, '07344168');
        classify.mockReturnValue('targetRefused');
        refusedIds.mockReturnValueOnce(['b']).mockReturnValueOnce(['b', 'c']);
        approvePairing.mockRejectedValue(new Error('403'));

        await act(async () => {
            await result.current.approve([
                { type: 'cloud', cloudId: 'a' },
                { type: 'cloud', cloudId: 'b' },
            ]);
        });
        expect(result.current.refusedIds).toEqual(['b']);
        expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });

        await act(async () => {
            await result.current.approve({ type: 'cloud', cloudId: 'a' });
        });
        expect(result.current.refusedIds).toEqual(['b', 'c']);
        expect(refusedIds).toHaveBeenCalledTimes(2);
    });

    it('reads no refused clouds from an error that is not a target refusal', async () => {
        const { result } = start();
        await type(result, '07344168');
        classify.mockReturnValue('alreadyHandled');
        approvePairing.mockRejectedValueOnce(new Error('409'));

        await act(async () => {
            await result.current.approve({ type: 'relay' });
        });

        expect(refusedIds).not.toHaveBeenCalled();
        expect(result.current.refusedIds).toEqual([]);
    });

    it('forgets the refused clouds when another code is looked up', async () => {
        const { result } = start();
        await type(result, '07344168');
        classify.mockReturnValue('targetRefused');
        refusedIds.mockReturnValueOnce(['b']);
        approvePairing.mockRejectedValueOnce(new Error('403'));
        await act(async () => {
            await result.current.approve({ type: 'cloud', cloudId: 'b' });
        });

        await type(result, '1234');
        await type(result, '12345678');

        expect(result.current.refusedIds).toEqual([]);
    });

    it('declines', async () => {
        const { result } = start();
        await type(result, '07344168');

        await act(async () => {
            await result.current.deny();
        });

        expect(denyPairing).toHaveBeenCalledWith('p-1');
        expect(onDecided).toHaveBeenCalledWith('denied');
        expect(result.current.state).toEqual({ step: 'deciding', check: CHECK });
    });

    it('drops a decision that lands after reset', async () => {
        let settle: (value: unknown) => void = () => undefined;
        approvePairing.mockReturnValueOnce(new Promise(resolve => (settle = resolve)));
        const { result } = start();
        await type(result, '07344168');

        const decided = result.current.approve({ type: 'relay' });
        await act(() => result.current.reset());
        expect(result.current.state).toEqual({ step: 'input' });

        await act(async () => {
            settle({ pairingId: 'p-1', status: 'approved' });
            await decided;
        });

        expect(onDecided).not.toHaveBeenCalled();
        expect(result.current.state).toEqual({ step: 'input' });
    });

    it('drops a failed decision that lands after reset', async () => {
        let fail: (reason: unknown) => void = () => undefined;
        denyPairing.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)));
        const { result } = start();
        await type(result, '07344168');

        const decided = result.current.deny();
        await act(() => result.current.reset());

        await act(async () => {
            fail(new Error('Network Error'));
            await decided;
        });

        expect(classify).not.toHaveBeenCalledWith('deny', expect.anything());
        expect(onDecided).not.toHaveBeenCalled();
        expect(result.current).toMatchObject({ code: '', error: null, state: { step: 'input' } });
    });

    it('drops a decision that lands after the code was changed', async () => {
        let fail: (reason: unknown) => void = () => undefined;
        approvePairing.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)));
        const { result } = start();
        await type(result, '07344168');

        const decided = result.current.approve({ type: 'relay' });
        await type(result, '0734');

        await act(async () => {
            fail(new Error('Network Error'));
            await decided;
        });

        expect(classify).not.toHaveBeenCalledWith('approve', expect.anything());
        expect(onDecided).not.toHaveBeenCalled();
        expect(result.current).toMatchObject({ code: '0734', error: null, state: { step: 'input' } });
    });

    it('keeps the new decision when an old one lands after a reset', async () => {
        let failOld: (reason: unknown) => void = () => undefined;
        let settleNew: (value: unknown) => void = () => undefined;
        approvePairing
            .mockReturnValueOnce(new Promise((_resolve, reject) => (failOld = reject)))
            .mockReturnValueOnce(new Promise(resolve => (settleNew = resolve)));
        const { result } = start();
        await type(result, '07344168');

        const oldDecision = result.current.approve({ type: 'relay' });
        await act(() => result.current.reset());
        await type(result, '07344168');
        const newDecision = result.current.approve({ type: 'relay' });

        await act(async () => {
            failOld(new Error('Network Error'));
            await oldDecision;
        });
        expect(result.current).toMatchObject({ error: null, state: { step: 'deciding', check: CHECK } });
        expect(onDecided).not.toHaveBeenCalled();

        await act(async () => {
            settleNew({ pairingId: 'p-1', status: 'approved' });
            await newDecision;
        });
        expect(onDecided).toHaveBeenCalledTimes(1);
        expect(onDecided).toHaveBeenCalledWith('approved');
    });

    it('looks the same code up again on retry', async () => {
        checkPairing.mockRejectedValueOnce(new Error('Network Error'));
        classify.mockReturnValueOnce('unknown');
        const { result } = start();
        await type(result, '07344168');

        await act(async () => {
            result.current.retry();
        });

        expect(checkPairing).toHaveBeenCalledTimes(2);
        expect(result.current.state).toEqual({ step: 'confirm', check: CHECK });
    });
});
