import {
    RELAY_SLOT,
    cancelPhoneLogin,
    confirmPhoneLogin,
    getIdentityContext,
    readSessionDeviceId,
    retryPhoneLogin,
    runtimeData,
    runtimeEngine,
    sessionCommands,
    waitUntilVerified,
} from '@chatic/runtime/api';
import { PHONE_LOGIN_NO_TOKEN, PHONE_LOGIN_SWITCH_FAILED } from '@chatic/runtime/api/session';
import { phoneCountryDialCode, readInternationalInput, readMobileNumber } from '@chatic/format/phone';

import type { CliIo } from '../cli';
import { startConnection } from '../connection';
import type { Prompter } from '../tty/prompt';

export const PHONE_CODE_LENGTH = 6;
export const PHONE_RESEND_COOLDOWN_MS = 60_000;
export const RELAY_VERIFY_TIMEOUT_MS = 10_000;

export type PhoneLoginError =
    | 'invalidNumber'
    | 'noCountry'
    | 'noPhone'
    | 'unknownCountry'
    | 'invalidCode'
    | 'deviceFailed'
    | 'relayUnreachable'
    | 'tooManySends'
    | 'sendFailed'
    | 'cooldown'
    | 'resendFailed'
    | 'wrongCode'
    | 'attemptsExceeded'
    | 'codeExpired'
    | 'verifyFailed'
    | 'sessionSwitchFailed';

export const PHONE_LOGIN_MESSAGES: Record<PhoneLoginError, string> = {
    invalidNumber: 'That is not a valid mobile number.',
    noCountry: 'Give the number with its country code (+82 10…), or add --country <code>.',
    noPhone: 'Without a terminal, give --phone <number> (and --code <code> to confirm).',
    unknownCountry: 'Unknown --country; use a two-letter code such as KR.',
    invalidCode: `The code is ${PHONE_CODE_LENGTH} digits.`,
    deviceFailed: 'This device could not be registered with DoU.',
    relayUnreachable: 'DoU could not be reached. Check the network and try again.',
    tooManySends: 'Too many codes were sent to this number. Try again later.',
    sendFailed: 'The code could not be sent.',
    cooldown: 'Wait a minute before asking for another code.',
    resendFailed: 'A new code could not be sent.',
    wrongCode: 'That code is wrong.',
    attemptsExceeded: 'Too many wrong codes. Ask for a new code.',
    codeExpired: 'The code expired. Ask for a new code.',
    verifyFailed: 'The code could not be confirmed.',
    sessionSwitchFailed: 'The code was accepted, but the session did not switch. Run the login again.',
};

const BAD_INPUT: ReadonlySet<PhoneLoginError> = new Set([
    'invalidNumber',
    'noCountry',
    'noPhone',
    'unknownCountry',
    'invalidCode',
]);

export const exitCodeOf = (error: PhoneLoginError): number => (BAD_INPUT.has(error) ? 2 : 1);

export interface PhoneLoginPorts {
    isSignedIn(): boolean;
    registerDevice(): Promise<unknown>;
    connect(): () => void;
    waitForRelay(timeoutMs: number): Promise<boolean>;
    sendCode(phone: string, options: { countryCode: string; resend?: boolean }): Promise<{ expiredAt: number }>;
    confirm(phone: string, code: string, options: { countryCode: string }): Promise<{ isNew: boolean }>;
    retry(): Promise<{ isNew: boolean }>;
    cancel(): void;
    now(): number;
}

export const livePhonePorts = (): PhoneLoginPorts => ({
    isSignedIn: () => getIdentityContext().isAuthenticated,
    registerDevice: () => sessionCommands().loginGuestByDevice(readSessionDeviceId()),
    connect: () => startConnection(runtimeEngine()),
    waitForRelay: timeoutMs => waitUntilVerified(RELAY_SLOT, timeoutMs),
    sendCode: (phone, { countryCode, resend }) =>
        runtimeData()
            .repositories()
            .auth.sendPhoneCode(phone, { mode: 'login', countryCode, ...(resend ? { resend } : {}) }),
    confirm: (phone, code, options) => confirmPhoneLogin(phone, code, options),
    retry: () => retryPhoneLogin(),
    cancel: () => cancelPhoneLogin(),
    now: () => Date.now(),
});

export interface PhoneNumber {
    e164: string;
    country: string;
}

export const normalCountry = (value: string | undefined): string | null => {
    const upper = value?.trim().toUpperCase();
    return upper && phoneCountryDialCode(upper) ? upper : null;
};

export const localeCountry = (env: Record<string, string | undefined>): string | null => {
    for (const name of ['LC_ALL', 'LC_MESSAGES', 'LANG']) {
        const region = /^[a-z]{2,3}[_-]([A-Za-z]{2})\b/.exec(env[name] ?? '')?.[1];
        if (region) return normalCountry(region);
    }
    try {
        return normalCountry(new Intl.Locale(Intl.DateTimeFormat().resolvedOptions().locale).region);
    } catch {
        return null;
    }
};

export const readPhone = (input: string, country: string | null): PhoneNumber | PhoneLoginError => {
    const trimmed = input.trim();
    const region = trimmed.startsWith('+') ? (readInternationalInput(trimmed)?.country ?? null) : country;
    if (!region) return trimmed.startsWith('+') ? 'invalidNumber' : 'noCountry';
    const number = readMobileNumber(trimmed, region);
    return number ? { e164: number.e164, country: number.country } : 'invalidNumber';
};

const statusOf = (error: unknown): number | undefined => {
    const carried = (error as { errorCode?: unknown } | null)?.errorCode;
    if (typeof carried === 'number') return carried;
    const message = error instanceof Error ? error.message : String(error);
    const leading = /^\s*([1-5]\d{2})\b/.exec(message);
    return leading ? Number(leading[1]) : undefined;
};

const failureCodeOf = (error: unknown): unknown => (error as { code?: unknown } | null)?.code;

export const sendErrorOf = (error: unknown, resend: boolean): PhoneLoginError => {
    if (statusOf(error) === 429) {
        const message = error instanceof Error ? error.message : String(error);
        return resend || /cooldown/i.test(message) ? 'cooldown' : 'tooManySends';
    }
    return resend ? 'resendFailed' : 'sendFailed';
};

export const confirmErrorOf = (error: unknown): PhoneLoginError => {
    if (failureCodeOf(error) === PHONE_LOGIN_SWITCH_FAILED) return 'sessionSwitchFailed';
    if (failureCodeOf(error) === PHONE_LOGIN_NO_TOKEN) return 'verifyFailed';
    const status = statusOf(error);
    if (status === 403) return 'wrongCode';
    if (status === 429) return 'attemptsExceeded';
    if (status === 400) return 'codeExpired';
    return 'verifyFailed';
};

export interface PhoneLoginInput {
    io: CliIo;
    json: boolean;
    env: Record<string, string | undefined>;
    phone?: string;
    code?: string;
    country?: string;
    prompter?: Prompter;
    signal?: AbortSignal;
}

type Outcome<T> = { ok: true; value: T } | { ok: false; error: PhoneLoginError | 'aborted' };

const failed = <T>(error: PhoneLoginError | 'aborted'): Outcome<T> => ({ ok: false, error });

const ABORTED_EXIT = 130;

const describeError = (error: unknown): string => {
    const status = statusOf(error);
    return status ? `status ${status}` : error instanceof Error ? error.name : typeof error;
};

const untilAbort = (work: Promise<boolean>, signal?: AbortSignal): Promise<boolean> => {
    if (!signal) return work;
    if (signal.aborted) return Promise.resolve(false);
    return new Promise(resolve => {
        const onAbort = (): void => resolve(false);
        signal.addEventListener('abort', onAbort, { once: true });
        work.then(resolve, () => resolve(false)).finally(() => signal.removeEventListener('abort', onAbort));
    });
};

interface Run {
    input: PhoneLoginInput;
    ports: PhoneLoginPorts;
    number: PhoneNumber;
}

const readySession = async ({ input, ports }: Run): Promise<Outcome<null>> => {
    if (!ports.isSignedIn()) {
        try {
            await ports.registerDevice();
        } catch (error) {
            input.io.err(`device registration failed (${describeError(error)})`);
            return failed('deviceFailed');
        }
    }
    if (input.signal?.aborted) return failed('aborted');
    const verified = await untilAbort(ports.waitForRelay(RELAY_VERIFY_TIMEOUT_MS), input.signal);
    if (input.signal?.aborted) return failed('aborted');
    return verified ? { ok: true, value: null } : failed('relayUnreachable');
};

const send = async ({ input, ports, number }: Run, resend: boolean): Promise<Outcome<number>> => {
    if (input.signal?.aborted) return failed('aborted');
    try {
        const sent = await ports.sendCode(number.e164, { countryCode: number.country, ...(resend ? { resend } : {}) });
        return { ok: true, value: sent.expiredAt };
    } catch (error) {
        input.io.err(`sending the code failed (${describeError(error)})`);
        return failed(sendErrorOf(error, resend));
    }
};

const confirm = async ({ input, ports, number }: Run, code: string): Promise<Outcome<{ isNew: boolean }>> => {
    if (input.signal?.aborted) return failed('aborted');
    try {
        return { ok: true, value: await ports.confirm(number.e164, code, { countryCode: number.country }) };
    } catch (error) {
        const reason = confirmErrorOf(error);
        if (reason !== 'sessionSwitchFailed') {
            input.io.err(`confirming the code failed (${describeError(error)})`);
            return failed(reason);
        }
        try {
            return { ok: true, value: await ports.retry() };
        } catch {
            return failed('sessionSwitchFailed');
        }
    }
};

const isCode = (value: string): boolean => new RegExp(`^\\d{${PHONE_CODE_LENGTH}}$`).test(value);

const report = (input: PhoneLoginInput, error: PhoneLoginError | 'aborted'): number => {
    if (error === 'aborted') {
        input.io.err('sign-in aborted');
        return ABORTED_EXIT;
    }
    if (input.json) input.io.out(JSON.stringify({ event: 'failed', reason: error }));
    input.io.err(PHONE_LOGIN_MESSAGES[error]);
    return exitCodeOf(error);
};

const signedIn = (input: PhoneLoginInput, result: { isNew: boolean }): number => {
    if (input.json) input.io.out(JSON.stringify({ event: 'done', isNew: result.isNew }));
    else input.io.err(result.isNew ? 'Signed in with a new account.' : 'Signed in.');
    return 0;
};

const minutesLeft = (expiredAt: number, now: number): number => Math.max(1, Math.round((expiredAt - now) / 60_000));

const numberHint = (input: string, country: string | null): string | null =>
    !input.trim().startsWith('+') && country
        ? `It was read as a local number in ${country}; add --country or start with +<country code>.`
        : null;

const askPhone = async (input: PhoneLoginInput, prompter: Prompter, country: string | null): Promise<PhoneNumber> => {
    const local = country ? `, or a local number in ${country}` : '';
    for (;;) {
        const answer = await prompter.ask(`Mobile number (+82 10…${local}): `);
        const read = readPhone(answer, country);
        if (typeof read !== 'string') return read;
        input.io.err(PHONE_LOGIN_MESSAGES[read]);
    }
};

const interactive = async (run: Run, prompter: Prompter): Promise<number> => {
    const { input, ports, number } = run;
    const { io } = input;
    const ready = await readySession(run);
    if (!ready.ok) return report(input, ready.error);
    const first = await send(run, false);
    if (!first.ok) return report(input, first.error);
    let resendAt = ports.now() + PHONE_RESEND_COOLDOWN_MS;
    io.err(
        `Sent a ${PHONE_CODE_LENGTH}-digit code to ${number.e164}. It expires in ${minutesLeft(first.value, ports.now())} min.`
    );
    for (;;) {
        const answer = (await prompter.ask('Code (r to send a new one): ')).trim();
        if (answer.toLowerCase() === 'r') {
            const wait = Math.ceil((resendAt - ports.now()) / 1000);
            if (wait > 0) {
                io.err(`You can ask for a new code in ${wait} s.`);
                continue;
            }
            const again = await send(run, true);
            if (!again.ok) {
                if (again.error === 'aborted') return report(input, again.error);
                if (again.error === 'cooldown') resendAt = ports.now() + PHONE_RESEND_COOLDOWN_MS;
                io.err(PHONE_LOGIN_MESSAGES[again.error]);
                continue;
            }
            resendAt = ports.now() + PHONE_RESEND_COOLDOWN_MS;
            io.err(`Sent a new code. It expires in ${minutesLeft(again.value, ports.now())} min.`);
            continue;
        }
        if (!isCode(answer)) {
            io.err(PHONE_LOGIN_MESSAGES.invalidCode);
            continue;
        }
        const result = await confirm(run, answer);
        if (result.ok) return signedIn(input, result.value);
        if (result.error === 'wrongCode') {
            io.err(PHONE_LOGIN_MESSAGES.wrongCode);
            continue;
        }
        if (result.error === 'codeExpired') {
            io.err(`${PHONE_LOGIN_MESSAGES.codeExpired} Type r.`);
            continue;
        }
        return report(input, result.error);
    }
};

const unattended = async (run: Run, code: string | undefined): Promise<number> => {
    const { input, number } = run;
    const ready = await readySession(run);
    if (!ready.ok) return report(input, ready.error);
    if (code === undefined) {
        const sent = await send(run, false);
        if (!sent.ok) return report(input, sent.error);
        const expiresAt = new Date(sent.value).toISOString();
        if (input.json) input.io.out(JSON.stringify({ event: 'code_sent', expiresAt }));
        else input.io.err(`Sent a code to ${number.e164}. Run again with --code <code> before ${expiresAt}.`);
        return 0;
    }
    const result = await confirm(run, code);
    return result.ok ? signedIn(input, result.value) : report(input, result.error);
};

const givenNumber = (input: PhoneLoginInput, country: string | null): PhoneNumber | PhoneLoginError => {
    if (input.phone === undefined) return 'noPhone';
    const read = readPhone(input.phone, country);
    if (read === 'invalidNumber') {
        const hint = numberHint(input.phone, country);
        if (hint) input.io.err(hint);
    }
    return read;
};

export const phoneLogin = async (
    input: PhoneLoginInput,
    ports: PhoneLoginPorts = livePhonePorts()
): Promise<number> => {
    const country = input.country !== undefined ? normalCountry(input.country) : localeCountry(input.env);
    if (!country && input.country !== undefined) return report(input, 'unknownCountry');
    const prompter = input.code === undefined ? input.prompter : undefined;
    const code = input.code?.trim();
    if (code !== undefined && !isCode(code)) return report(input, 'invalidCode');
    const number =
        prompter && input.phone === undefined ? await askPhone(input, prompter, country) : givenNumber(input, country);
    if (typeof number === 'string') return report(input, number);
    if (input.signal?.aborted) return report(input, 'aborted');
    const disconnect = ports.connect();
    try {
        const run = { input, ports, number };
        return prompter ? await interactive(run, prompter) : await unattended(run, code);
    } finally {
        ports.cancel();
        disconnect();
    }
};
