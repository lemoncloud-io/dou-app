import { classifyInviteAcceptError } from './inviteAcceptErrors';
import { createInviteAcceptFlow, needsInvitePhoneVerify, type InviteAcceptDeps } from './inviteAcceptFlow';

const failure = (status: number, data: string) =>
    Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data } });

const invite = { cloudId: 'c1', last4: '5678' };

const makeDeps = (overrides: Partial<InviteAcceptDeps> = {}) => {
    const deps = {
        sendCode: jest.fn().mockResolvedValue({}),
        issueToken: jest.fn().mockResolvedValue({ acceptToken: 'tok-1', cloudId: 'c1', linkable: true }),
        accept: jest.fn().mockResolvedValue(undefined),
        ...overrides,
    };
    return deps as typeof deps & InviteAcceptDeps;
};

const verifiedFlow = async (deps: InviteAcceptDeps, signedIn = false) => {
    const flow = createInviteAcceptFlow(deps, { invite, signedIn, verify: true });
    await flow.begin();
    await flow.sendCode('01012345678', '82');
    return flow;
};

describe('needsInvitePhoneVerify', () => {
    it('A1: asks for the phone on a phone invite when the flag is on', () => {
        expect(needsInvitePhoneVerify(invite, true)).toBe(true);
    });

    it('A2 H1 H3: skips the phone on an email invite, an invite with no cloud, or with the flag off', () => {
        expect(needsInvitePhoneVerify({ cloudId: 'c1' }, true)).toBe(false);
        expect(needsInvitePhoneVerify({ last4: '5678' }, true)).toBe(false);
        expect(needsInvitePhoneVerify(invite, false)).toBe(false);
    });
});

describe('createInviteAcceptFlow', () => {
    it('A1: accepts without signing in: code, token, accept with the token, then the sign-in card', async () => {
        const deps = makeDeps();
        const flow = await verifiedFlow(deps);

        expect(flow.state.step).toBe('code');
        expect(deps.sendCode).toHaveBeenCalledWith({ phone: '01012345678', countryCode: '82', resend: false });

        const state = await flow.confirmCode('123456');

        expect(deps.issueToken).toHaveBeenCalledWith({
            target: 'c1',
            phone: '01012345678',
            countryCode: '82',
            otp: '123456',
        });
        expect(deps.accept).toHaveBeenCalledWith({ acceptToken: 'tok-1' });
        expect(state).toMatchObject({ step: 'entered', afterEntry: 'signInCard', linkable: true });
    });

    it('C1: accepts while signed in with the same token and shows no sign-in card', async () => {
        const deps = makeDeps();
        const flow = await verifiedFlow(deps, true);

        const state = await flow.confirmCode('123456');

        expect(deps.accept).toHaveBeenCalledWith({ acceptToken: 'tok-1' });
        expect(state).toMatchObject({ step: 'entered', afterEntry: 'none' });
    });

    it('A2: accepts an email invite straight away with no token', async () => {
        const deps = makeDeps();
        const flow = createInviteAcceptFlow(deps, { invite: { cloudId: 'c1' }, signedIn: false, verify: false });

        const state = await flow.begin();

        expect(deps.sendCode).not.toHaveBeenCalled();
        expect(deps.issueToken).not.toHaveBeenCalled();
        expect(deps.accept).toHaveBeenCalledWith({ acceptToken: undefined });
        expect(state.step).toBe('entered');
    });

    it('A11 X3: stops on the owner refusal from the token issue', async () => {
        const deps = makeDeps({
            issueToken: jest.fn().mockRejectedValue(failure(403, '403 FORBIDDEN - owner cannot accept invite')),
        });
        const flow = await verifiedFlow(deps);

        const state = await flow.confirmCode('123456');

        expect(state).toMatchObject({ step: 'failed', failure: 'ownCloud' });
        expect(deps.accept).not.toHaveBeenCalled();
    });

    it('A3 A4 X5: counts wrong codes and blocks at five', async () => {
        const deps = makeDeps({
            issueToken: jest.fn().mockRejectedValue(failure(403, '403 NOT ALLOWED - otp mis-matched')),
        });
        const flow = await verifiedFlow(deps);

        for (let i = 0; i < 4; i++) {
            expect((await flow.confirmCode('000000')).failure).toBe('otpWrong');
        }
        expect((await flow.confirmCode('000000')).failure).toBe('otpLocked');
        await flow.confirmCode('000000');

        expect(deps.issueToken).toHaveBeenCalledTimes(5);
        expect(flow.state.step).toBe('code');
    });

    it('A6 C4 X6: shows the phone mismatch from the accept', async () => {
        const deps = makeDeps({
            accept: jest.fn().mockRejectedValue(failure(403, '403 FORBIDDEN - invite phone mismatch')),
        });
        const flow = await verifiedFlow(deps);

        expect(await flow.confirmCode('123456')).toMatchObject({ step: 'failed', failure: 'phoneMismatch' });
    });

    it('A7 X7: goes back to the code with the phone kept when the token expired', async () => {
        const deps = makeDeps({
            accept: jest.fn().mockRejectedValue(failure(400, '400 INVALID - invalid accept token')),
        });
        const flow = await verifiedFlow(deps);

        const state = await flow.confirmCode('123456');

        expect(state).toMatchObject({ step: 'code', failure: 'tokenExpired', phone: '01012345678' });
        expect(state.acceptToken).toBeUndefined();
    });

    it('A8 X8: retries the same accept with the same token after a 503', async () => {
        const accept = jest
            .fn()
            .mockRejectedValueOnce(failure(503, '503 Service Unavailable'))
            .mockResolvedValueOnce(undefined);
        const deps = makeDeps({ accept });
        const flow = await verifiedFlow(deps);

        expect(await flow.confirmCode('123456')).toMatchObject({ step: 'failed', failure: 'retryAccept' });
        const state = await flow.retryAccept();

        expect(accept).toHaveBeenNthCalledWith(2, { acceptToken: 'tok-1' });
        expect(deps.issueToken).toHaveBeenCalledTimes(1);
        expect(state.step).toBe('entered');
    });

    it('X11: shows the account mismatch', async () => {
        const deps = makeDeps({
            accept: jest.fn().mockRejectedValue(failure(403, '403 FORBIDDEN - invite account mismatch')),
        });
        const flow = await verifiedFlow(deps, true);

        expect(await flow.confirmCode('123456')).toMatchObject({ step: 'failed', failure: 'accountMismatch' });
    });

    it('A12 X12: shows one conflict for a 409 with no cause', async () => {
        const deps = makeDeps({
            accept: jest.fn().mockRejectedValue(failure(409, '409 CONFLICT - member conflict')),
        });
        const flow = await verifiedFlow(deps);

        expect(await flow.confirmCode('123456')).toMatchObject({ step: 'failed', failure: 'memberConflict' });
    });

    it('A13 X13: a flow started again after a restart begins at the invite with no token', async () => {
        const deps = makeDeps({ accept: jest.fn(() => new Promise<void>(() => undefined)) });
        const first = await verifiedFlow(deps);
        void first.confirmCode('123456');
        await Promise.resolve();
        await Promise.resolve();

        const again = createInviteAcceptFlow(makeDeps(), { invite, signedIn: false, verify: true });

        expect(again.state).toMatchObject({ step: 'confirm' });
        expect(again.state.acceptToken).toBeUndefined();
    });

    it('keeps the phone step when sending the code fails', async () => {
        const deps = makeDeps({ sendCode: jest.fn().mockRejectedValue(failure(429, '429 otp cooldown')) });
        const flow = createInviteAcceptFlow(deps, { invite, signedIn: false, verify: true });
        await flow.begin();

        expect(await flow.sendCode('01012345678')).toMatchObject({ step: 'phone', failure: 'otpCooldown' });
    });
});

describe('classifyInviteAcceptError', () => {
    it.each([
        ['accept', failure(400, '400 timeout by invite'), 'expired'],
        ['accept', failure(400, '400 grace-timeout by invite'), 'expired'],
        ['accept', failure(403, '403 accept token required'), 'updateApp'],
        ['accept', failure(403, '403 invite account mismatch'), 'accountMismatch'],
        ['token', failure(404, '404 NOT FOUND - cloud[c1] not found'), 'cloudGone'],
        ['token', failure(403, '403 FORBIDDEN - cloud[c1] is released'), 'cloudGone'],
        ['token', failure(400, '400 INVALID - otp expired'), 'otpExpired'],
        ['token', failure(400, '400 otp required (send first)'), 'otpResend'],
        ['token', failure(403, '403 paired session cannot accept invite'), 'unavailable'],
        ['token', new Error('Network Error'), 'network'],
        ['accept', new Error('Network Error'), 'retryAccept'],
        ['accept', new Error('timeout: 15000ms'), 'retryAccept'],
        ['accept', Object.assign(new Error('timeout exceeded'), { code: 'ECONNABORTED' }), 'retryAccept'],
        ['token', Object.assign(new Error('timeout exceeded'), { code: 'ECONNABORTED' }), 'network'],
    ] as const)('A5 A9 X1 X9 X10: classifies a %s failure', (stage, error, expected) => {
        expect(classifyInviteAcceptError(stage, error)).toBe(expected);
    });
});
