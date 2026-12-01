import { pairNode } from '@chatic/host-node';

import type { CommandContext } from '../cli';
import { googleLogin } from '../login/google';
import { phoneLogin } from '../login/phone';
import { renderQr } from '../tty/qr';
import { chooseNumber } from '../tty/prompt';
import type { Choice } from '../tty/prompt';

export type LoginMethod = 'pair' | 'phone' | 'google';

export const LOGIN_METHODS: Choice<LoginMethod>[] = [
    { value: 'pair', label: 'Approve from another device (scan the QR or type the code)', available: true },
    { value: 'phone', label: 'Phone verification code', available: true },
    { value: 'google', label: 'Google account (in your browser)', available: true },
];

const isMethod = (value: string): value is LoginMethod => LOGIN_METHODS.some(method => method.value === value);

const spacedCode = (code: string): string => (code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code);

const minutesLeft = (expiredAt: number): number => Math.max(1, Math.round((expiredAt - Date.now()) / 60_000));

const pickMethod = async ({ io, login }: CommandContext): Promise<LoginMethod | null> => {
    const given = login?.method;
    if (given !== undefined) {
        if (!isMethod(given)) {
            io.err(`unknown sign-in method ${given}; use pair, phone or google`);
            return null;
        }
        if (!LOGIN_METHODS.find(method => method.value === given)?.available) {
            io.err(`sign-in with ${given} is not available yet; use pair, phone or google`);
            return null;
        }
        return given;
    }
    if (!login?.prompter) return 'pair';
    return chooseNumber(login.prompter, io.err, `Sign in to DoU (${login.stage})`, LOGIN_METHODS);
};

export const loginCommand = async (context: CommandContext): Promise<number> => {
    const { io, signal, login } = context;
    const json = login?.json === true;
    const method = await pickMethod(context);
    if (!method) return 2;
    if (method === 'google') return googleLogin({ io, signal, stage: context.stage, env: context.env, json });
    if (method === 'phone') {
        return phoneLogin({
            io,
            json,
            env: context.env,
            signal,
            ...(login?.phone !== undefined ? { phone: login.phone } : {}),
            ...(login?.code !== undefined ? { code: login.code } : {}),
            ...(login?.country !== undefined ? { country: login.country } : {}),
            ...(login?.prompter ? { prompter: login.prompter } : {}),
        });
    }
    const ended = await pairNode({
        signal,
        onChange: state => {
            if (state.phase !== 'waiting') return;
            if (json) {
                io.out(
                    JSON.stringify({
                        event: 'code',
                        code: state.code,
                        expiresAt: new Date(state.expiredAt).toISOString(),
                    })
                );
                return;
            }
            if (login?.prompter) renderQr(state.code).forEach(line => io.err(line));
            io.err(`Code ${spacedCode(state.code)} — approve it in DoU on a device that is signed in.`);
            io.err(`It expires in ${minutesLeft(state.expiredAt)} min. Waiting for approval…`);
        },
    }).catch(error => {
        if (signal.aborted) return null;
        throw error;
    });
    if (!ended) {
        io.err('sign-in aborted');
        return 130;
    }
    if (ended.phase === 'done') {
        if (json) io.out(JSON.stringify({ event: 'done', target: ended.target }));
        else io.err(`Signed in (${ended.target.type}).`);
        return 0;
    }
    const status = ended.phase === 'failed' ? ended.status : undefined;
    if (json) io.out(JSON.stringify({ event: 'ended', phase: ended.phase, ...(status ? { status } : {}) }));
    else io.err(status ? `Sign-in failed (status ${status}).` : `Sign-in ${ended.phase}.`);
    return 1;
};
