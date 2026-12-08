import { PHONE_LOGIN_NO_TOKEN, PHONE_LOGIN_SWITCH_FAILED } from '@chatic/runtime/api/session';

import {
    PHONE_LOGIN_MESSAGES,
    PHONE_RESEND_COOLDOWN_MS,
    SKIP_CODE,
    confirmErrorOf,
    deliverySwitches,
    localeCountry,
    phoneLogin,
    readPhone,
    sendErrorOf,
} from './phone';
import type { PhoneLoginInput, PhoneLoginPorts } from './phone';

const NUMBER = '+821012345678';
const status = (code: number): Error => new Error(`${code} SOMETHING`);
const failure = (code: string): Error => Object.assign(new Error('x'), { code });

const fakePorts = (overrides: Partial<PhoneLoginPorts> = {}) => {
    let clock = 1_000_000;
    const disconnect = jest.fn();
    const ports = {
        isSignedIn: jest.fn(() => false),
        registerDevice: jest.fn(async () => undefined),
        connect: jest.fn(() => disconnect),
        waitForRelay: jest.fn(async () => true),
        sendCode: jest.fn(async () => ({ expiredAt: clock + 180_000 })),
        confirm: jest.fn(async () => ({ isNew: false })),
        retry: jest.fn(async () => ({ isNew: false })),
        cancel: jest.fn(),
        now: jest.fn(() => clock),
    };
    return { ports: { ...ports, ...overrides }, calls: ports, disconnect, advance: (ms: number) => (clock += ms) };
};

const run = (input: Partial<PhoneLoginInput>, ports: PhoneLoginPorts) => {
    const out: string[] = [];
    const err: string[] = [];
    const io = { out: (line: string) => out.push(line), err: (line: string) => err.push(line) };
    const done = phoneLogin({ io, json: false, env: { LANG: 'ko_KR.UTF-8' }, ...input }, ports);
    return { out, err, done };
};

const scripted = (answers: string[]) => ({ ask: jest.fn(async () => answers.shift() ?? ''), close: jest.fn() });

describe('readPhone', () => {
    it('reads E.164 without a country and a local number with one', () => {
        expect(readPhone('+82 10-1234-5678', null)).toEqual({ e164: NUMBER, country: 'KR' });
        expect(readPhone('010-1234-5678', 'KR')).toEqual({ e164: NUMBER, country: 'KR' });
        expect(readPhone('+1 415 555 2671', 'KR')).toEqual({ e164: '+14155552671', country: 'US' });
    });

    it('refuses a number that is not a mobile number and a local number with no country', () => {
        expect(readPhone('12', 'KR')).toBe('invalidNumber');
        expect(readPhone('+82 2 123 4567', null)).toBe('invalidNumber');
        expect(readPhone('010-1234-5678', null)).toBe('noCountry');
    });
});

describe('localeCountry', () => {
    it('takes the region from the locale variables', () => {
        expect(localeCountry({ LANG: 'ko_KR.UTF-8' })).toBe('KR');
        expect(localeCountry({ LC_ALL: 'en_US.UTF-8', LANG: 'ko_KR.UTF-8' })).toBe('US');
    });
});

describe('error mapping', () => {
    it('maps send failures like the web sign-in', () => {
        expect(sendErrorOf(status(429), false)).toBe('tooManySends');
        expect(sendErrorOf(new Error('429 TOO MANY REQUESTS - otp cooldown'), false)).toBe('cooldown');
        expect(sendErrorOf(status(429), true)).toBe('cooldown');
        expect(sendErrorOf(status(500), false)).toBe('sendFailed');
        expect(sendErrorOf(status(500), true)).toBe('resendFailed');
    });

    it('maps confirm failures like the web sign-in', () => {
        expect(confirmErrorOf(status(403))).toBe('wrongCode');
        expect(confirmErrorOf(Object.assign(new Error('x'), { errorCode: 429 }))).toBe('attemptsExceeded');
        expect(confirmErrorOf(status(400))).toBe('codeExpired');
        expect(confirmErrorOf(failure(PHONE_LOGIN_SWITCH_FAILED))).toBe('sessionSwitchFailed');
        expect(confirmErrorOf(failure(PHONE_LOGIN_NO_TOKEN))).toBe('verifyFailed');
        expect(confirmErrorOf(new Error('offline'))).toBe('verifyFailed');
    });
});

describe('phoneLogin without a terminal', () => {
    it('registers the device, sends the code and prints code_sent', async () => {
        const { ports, disconnect } = fakePorts();
        const { out, done } = run({ json: true, phone: '010-1234-5678' }, ports);
        await expect(done).resolves.toBe(0);
        expect(ports.registerDevice).toHaveBeenCalledTimes(1);
        expect(ports.sendCode).toHaveBeenCalledWith(NUMBER, { countryCode: 'KR' });
        expect(out.map(line => JSON.parse(line))).toEqual([
            { event: 'code_sent', expiresAt: new Date(1_180_000).toISOString() },
        ]);
        expect(disconnect).toHaveBeenCalled();
        expect(ports.cancel).toHaveBeenCalled();
    });

    it('keeps an existing session instead of registering again', async () => {
        const { ports } = fakePorts({ isSignedIn: jest.fn(() => true) });
        await expect(run({ json: true, phone: NUMBER }, ports).done).resolves.toBe(0);
        expect(ports.registerDevice).not.toHaveBeenCalled();
    });

    it('confirms on the second call without sending again and never prints the code', async () => {
        const { ports } = fakePorts();
        const { out, err, done } = run({ json: true, phone: NUMBER, code: '482913' }, ports);
        await expect(done).resolves.toBe(0);
        expect(ports.sendCode).not.toHaveBeenCalled();
        expect(ports.confirm).toHaveBeenCalledWith(NUMBER, '482913', { countryCode: 'KR' });
        expect(out.map(line => JSON.parse(line))).toEqual([{ event: 'done', isNew: false }]);
        expect([...out, ...err].some(line => line.includes('482913'))).toBe(false);
    });

    it.each([
        [status(403), 'wrongCode'],
        [status(429), 'attemptsExceeded'],
        [status(400), 'codeExpired'],
        [failure(PHONE_LOGIN_NO_TOKEN), 'verifyFailed'],
    ])('exits 1 with a short message when the confirm fails (%s)', async (error, reason) => {
        const { ports } = fakePorts({ confirm: jest.fn(async () => Promise.reject(error)) });
        const { out, err, done } = run({ json: true, phone: NUMBER, code: '482913' }, ports);
        await expect(done).resolves.toBe(1);
        expect(JSON.parse(out[0])).toEqual({ event: 'failed', reason });
        expect(err.at(-1)).toBe(PHONE_LOGIN_MESSAGES[reason as keyof typeof PHONE_LOGIN_MESSAGES]);
    });

    it('retries the session switch once after the code was accepted', async () => {
        const { ports } = fakePorts({
            confirm: jest.fn(async () => Promise.reject(failure(PHONE_LOGIN_SWITCH_FAILED))),
            retry: jest.fn(async () => ({ isNew: true })),
        });
        await expect(run({ json: true, phone: NUMBER, code: '482913' }, ports).done).resolves.toBe(0);
        expect(ports.retry).toHaveBeenCalledTimes(1);
    });

    it('exits 1 when the switch fails again', async () => {
        const { ports } = fakePorts({
            confirm: jest.fn(async () => Promise.reject(failure(PHONE_LOGIN_SWITCH_FAILED))),
            retry: jest.fn(async () => Promise.reject(new Error('still'))),
        });
        const { err, done } = run({ phone: NUMBER, code: '482913' }, ports);
        await expect(done).resolves.toBe(1);
        expect(err.at(-1)).toBe(PHONE_LOGIN_MESSAGES.sessionSwitchFailed);
    });

    it.each([
        [{ phone: '12' }, 'invalidNumber'],
        [{ phone: NUMBER, code: '12ab' }, 'invalidCode'],
    ] as const)('exits 2 for bad input before sending anything (%j)', async (input, reason) => {
        const { ports } = fakePorts();
        const { err, done } = run(input, ports);
        await expect(done).resolves.toBe(2);
        expect(err.at(-1)).toBe(PHONE_LOGIN_MESSAGES[reason]);
        expect(ports.connect).not.toHaveBeenCalled();
        expect(ports.confirm).not.toHaveBeenCalled();
    });

    it('exits 2 with a JSON reason for an unknown country and when no number is given', async () => {
        const { ports } = fakePorts();
        const country = run({ json: true, phone: NUMBER, country: 'ZZ' }, ports);
        await expect(country.done).resolves.toBe(2);
        expect(JSON.parse(country.out[0])).toEqual({ event: 'failed', reason: 'unknownCountry' });
        const missing = run({ json: true }, ports);
        await expect(missing.done).resolves.toBe(2);
        expect(JSON.parse(missing.out[0])).toEqual({ event: 'failed', reason: 'noPhone' });
        expect(ports.connect).not.toHaveBeenCalled();
    });

    it('names the country it assumed for a local number it could not read', async () => {
        const { ports } = fakePorts();
        const { err, done } = run({ phone: '010-1234-5678', env: { LANG: 'en_US.UTF-8' } }, ports);
        await expect(done).resolves.toBe(2);
        expect(err).toContain('It was read as a local number in US; add --country or start with +<country code>.');
    });

    it.each([
        [status(429), 'tooManySends'],
        [status(500), 'sendFailed'],
    ])('exits 1 when the send fails (%s)', async (error, reason) => {
        const { ports } = fakePorts({ sendCode: jest.fn(async () => Promise.reject(error)) });
        const { out, done } = run({ json: true, phone: NUMBER }, ports);
        await expect(done).resolves.toBe(1);
        expect(JSON.parse(out[0])).toEqual({ event: 'failed', reason });
    });

    it('exits 1 when the device cannot register or the relay does not verify', async () => {
        const device = fakePorts({ registerDevice: jest.fn(async () => Promise.reject(status(500))) });
        await expect(run({ phone: NUMBER }, device.ports).done).resolves.toBe(1);
        const relay = fakePorts({ waitForRelay: jest.fn(async () => false) });
        const { err, done } = run({ phone: NUMBER }, relay.ports);
        await expect(done).resolves.toBe(1);
        expect(err.at(-1)).toBe(PHONE_LOGIN_MESSAGES.relayUnreachable);
        expect(relay.ports.sendCode).not.toHaveBeenCalled();
    });
});

describe('phoneLogin in a terminal', () => {
    it('asks again for an invalid number, then for the code, and signs in', async () => {
        const { ports } = fakePorts();
        const prompter = scripted(['12', '010-1234-5678', '1234', '482913']);
        const { err, done } = run({ prompter }, ports);
        await expect(done).resolves.toBe(0);
        expect(err).toContain(PHONE_LOGIN_MESSAGES.invalidNumber);
        expect(err).toContain(PHONE_LOGIN_MESSAGES.invalidCode);
        expect(err).toContain(`Sent a 6-digit code to ${NUMBER}. It expires in 3 min.`);
        expect(err.at(-1)).toBe('Signed in.');
        expect(err.some(line => line.includes('482913'))).toBe(false);
    });

    it('lets a wrong code be typed again', async () => {
        const confirm = jest.fn().mockRejectedValueOnce(status(403)).mockResolvedValueOnce({ isNew: true });
        const { ports } = fakePorts({ confirm });
        const { err, done } = run({ prompter: scripted([NUMBER, '111111', '482913']) }, ports);
        await expect(done).resolves.toBe(0);
        expect(err).toContain(PHONE_LOGIN_MESSAGES.wrongCode);
        expect(err.at(-1)).toBe('Signed in with a new account.');
    });

    it('resends only after the cooldown, with resend set', async () => {
        const fake = fakePorts();
        const answers = [NUMBER, 'r'];
        const prompter = {
            ask: jest.fn(async () => {
                const next = answers.shift();
                if (next !== undefined) return next;
                if (fake.calls.sendCode.mock.calls.length === 1) {
                    fake.advance(PHONE_RESEND_COOLDOWN_MS);
                    return 'r';
                }
                return '482913';
            }),
            close: jest.fn(),
        };
        const { err, done } = run({ prompter }, fake.ports);
        await expect(done).resolves.toBe(0);
        expect(err).toContain('You can ask for a new code in 60 s.');
        expect(fake.ports.sendCode).toHaveBeenLastCalledWith(NUMBER, { countryCode: 'KR', resend: true });
        expect(err).toContain('Sent a new code. It expires in 3 min.');
    });

    it('asks for a new code when the server says the code expired', async () => {
        const fake = fakePorts({
            confirm: jest.fn().mockRejectedValueOnce(status(400)).mockResolvedValueOnce({ isNew: false }),
        });
        const answers = [NUMBER, '482913'];
        const prompter = {
            ask: jest.fn(async () => {
                const next = answers.shift();
                if (next !== undefined) return next;
                if (fake.calls.sendCode.mock.calls.length === 1) {
                    fake.advance(PHONE_RESEND_COOLDOWN_MS);
                    return 'r';
                }
                return '482913';
            }),
            close: jest.fn(),
        };
        const { err, done } = run({ prompter }, fake.ports);
        await expect(done).resolves.toBe(0);
        expect(err).toContain(`${PHONE_LOGIN_MESSAGES.codeExpired} Type r.`);
        expect(fake.ports.sendCode).toHaveBeenCalledTimes(2);
    });

    it('goes straight to the code when --phone is given in a terminal', async () => {
        const { ports } = fakePorts();
        const prompter = scripted(['482913']);
        const { err, done } = run({ prompter, phone: NUMBER }, ports);
        await expect(done).resolves.toBe(0);
        expect(prompter.ask).toHaveBeenCalledTimes(1);
        expect(prompter.ask).toHaveBeenCalledWith('Code (r to send a new one): ');
        expect(err.at(-1)).toBe('Signed in.');
    });

    it('sends nothing when the command was aborted while the relay connected', async () => {
        const controller = new AbortController();
        const { ports } = fakePorts({
            waitForRelay: jest.fn(async () => {
                controller.abort();
                return true;
            }),
        });
        const { err, done } = run({ prompter: scripted([NUMBER]), signal: controller.signal }, ports);
        await expect(done).resolves.toBe(130);
        expect(ports.sendCode).not.toHaveBeenCalled();
        expect(err.at(-1)).toBe('sign-in aborted');
    });

    it('stops with exit 1 when too many wrong codes were typed', async () => {
        const { ports } = fakePorts({ confirm: jest.fn(async () => Promise.reject(status(429))) });
        const { err, done } = run({ prompter: scripted([NUMBER, '111111']) }, ports);
        await expect(done).resolves.toBe(1);
        expect(err.at(-1)).toBe(PHONE_LOGIN_MESSAGES.attemptsExceeded);
    });
});

describe('dev delivery switches', () => {
    it('maps the switches to the send parameters the web uses', () => {
        expect(deliverySwitches({})).toEqual({});
        expect(deliverySwitches({ dryRun: true })).toEqual({ dryRun: true });
        expect(deliverySwitches({ slack: true })).toEqual({ slack: true, sms: false });
    });

    it('refuses them outside the dev stage before connecting', async () => {
        const { ports } = fakePorts();
        const { err, done } = run({ phone: NUMBER, slack: true }, ports);
        await expect(done).resolves.toBe(2);
        expect(err.at(-1)).toBe(PHONE_LOGIN_MESSAGES.devOnly);
        expect(ports.connect).not.toHaveBeenCalled();
    });

    it('sends without delivery and confirms with the skip code in one unattended call', async () => {
        const { ports } = fakePorts();
        const { out, done } = run({ json: true, stage: 'dev', phone: NUMBER, skipCode: true }, ports);
        await expect(done).resolves.toBe(0);
        expect(ports.sendCode).toHaveBeenCalledWith(NUMBER, { countryCode: 'KR', dryRun: true });
        expect(ports.confirm).toHaveBeenCalledWith(NUMBER, SKIP_CODE, { countryCode: 'KR' });
        expect(out.map(line => JSON.parse(line))).toEqual([{ event: 'done', isNew: false }]);
    });

    it('passes --slack through on the dev stage and still waits for --code', async () => {
        const { ports } = fakePorts();
        const { done } = run({ json: true, stage: 'dev', phone: NUMBER, slack: true }, ports);
        await expect(done).resolves.toBe(0);
        expect(ports.sendCode).toHaveBeenCalledWith(NUMBER, { countryCode: 'KR', slack: true });
        expect(ports.confirm).not.toHaveBeenCalled();
    });

    it('asks how the code should arrive on the dev stage and takes the skip code', async () => {
        const { ports } = fakePorts();
        const prompter = scripted([NUMBER, '3', SKIP_CODE]);
        const { err, done } = run({ stage: 'dev', prompter }, ports);
        await expect(done).resolves.toBe(0);
        expect(err).toContain('How should the code arrive? (dev)');
        expect(ports.sendCode).toHaveBeenCalledWith(NUMBER, { countryCode: 'KR', dryRun: true });
        expect(ports.confirm).toHaveBeenCalledWith(NUMBER, SKIP_CODE, { countryCode: 'KR' });
    });

    it('keeps the skip code invalid on the prod stage', async () => {
        const { ports } = fakePorts();
        const prompter = scripted([NUMBER, SKIP_CODE, '482913']);
        const { err, done } = run({ prompter }, ports);
        await expect(done).resolves.toBe(0);
        expect(err).toContain(PHONE_LOGIN_MESSAGES.invalidCode);
        expect(ports.confirm).toHaveBeenCalledWith(NUMBER, '482913', { countryCode: 'KR' });
    });

    it('takes --code # on the dev stage after a dry run', async () => {
        const { ports } = fakePorts();
        const { done } = run({ json: true, stage: 'dev', phone: NUMBER, code: SKIP_CODE }, ports);
        await expect(done).resolves.toBe(0);
        expect(ports.sendCode).not.toHaveBeenCalled();
        expect(ports.confirm).toHaveBeenCalledWith(NUMBER, SKIP_CODE, { countryCode: 'KR' });
    });
});
