import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { DeployError, STOP, hideKeys, inputError } from './errors';
import type { AwsCredentials } from './sigv4';

export const CREDENTIAL_PROCESS_TIMEOUT_MS = 35_000;
export const STDERR_LINE_CHARS = 300;
const STDERR_KEEP_BYTES = 16_384;

const PROFILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export interface ProcessResult {
    code: number | null;
    stdout: string;
    stderr?: string;
    timedOut: boolean;
}

export type RunProcess = (
    argv: string[],
    options: { env: Record<string, string | undefined>; timeoutMs: number }
) => Promise<ProcessResult>;

export interface ProfileCredentials extends AwsCredentials {
    profile: string;
    region?: string;
    expiresAt?: string;
}

export interface CredentialOptions {
    env: Record<string, string | undefined>;
    home?: string;
    runProcess?: RunProcess;
    now?: () => number;
}

export const awsConfigPath = (env: Record<string, string | undefined>, home: string = homedir()): string =>
    env['AWS_CONFIG_FILE'] || join(home, '.aws', 'config');

export const parseAwsConfig = (text: string): Map<string, Map<string, string>> => {
    const profiles = new Map<string, Map<string, string>>();
    let current: Map<string, string> | undefined;
    for (const raw of text.split(/\r?\n/)) {
        if (/^\s*([#;]|$)/.test(raw)) continue;
        const section = /^\s*\[\s*([^\]]+?)\s*\]\s*$/.exec(raw);
        if (section) {
            const title = section[1] ?? '';
            const name = title === 'default' ? 'default' : /^profile\s+(\S+)$/.exec(title)?.[1];
            current = name ? (profiles.get(name) ?? new Map<string, string>()) : undefined;
            if (name && current) profiles.set(name, current);
            continue;
        }
        if (!current || /^\s/.test(raw)) continue;
        const pair = /^([^=]+?)\s*=\s*(.*)$/.exec(raw);
        if (pair?.[1]) current.set(pair[1].trim(), (pair[2] ?? '').trim());
    }
    return profiles;
};

export const splitCommand = (line: string): string[] => {
    const words: string[] = [];
    let word = '';
    let started = false;
    let quote: '"' | "'" | null = null;
    for (let i = 0; i < line.length; i++) {
        const c = line.charAt(i);
        if (quote === "'") {
            if (c === "'") quote = null;
            else word += c;
        } else if (quote === '"') {
            if (c === '"') quote = null;
            else if (c === '\\' && (line[i + 1] === '"' || line[i + 1] === '\\')) word += line.charAt(++i);
            else word += c;
        } else if (c === '"' || c === "'") {
            quote = c;
            started = true;
        } else if (/\s/.test(c)) {
            if (started) words.push(word);
            word = '';
            started = false;
        } else {
            word += c === '\\' && i + 1 < line.length ? line.charAt(++i) : c;
            started = true;
        }
    }
    if (quote) throw new Error('unclosed quote');
    if (started) words.push(word);
    return words;
};

export const runCredentialProcess: RunProcess = (argv, { env, timeoutMs }) =>
    new Promise(resolve => {
        const [program, ...args] = argv;
        if (!program) {
            resolve({ code: null, stdout: '', timedOut: false });
            return;
        }
        const chunks: Buffer[] = [];
        let stderr = Buffer.alloc(0);
        const child = spawn(program, args, {
            env: Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => e[1] !== undefined)),
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true,
        });
        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            child.kill();
        }, timeoutMs);
        child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
        child.stderr.on('data', (chunk: Buffer) => {
            stderr = Buffer.concat([stderr, chunk]).subarray(-STDERR_KEEP_BYTES);
        });
        child.on('error', () => {
            clearTimeout(timer);
            resolve({ code: null, stdout: '', timedOut });
        });
        child.on('close', code => {
            clearTimeout(timer);
            resolve({
                code,
                stdout: Buffer.concat(chunks).toString('utf8'),
                stderr: stderr.toString('utf8'),
                timedOut,
            });
        });
    });

const credentialError = (reason: string, message: string): DeployError =>
    new DeployError(1, 'credentials', reason, message);

const GRANT_HINT =
    'Get an access key for the cloud to deploy to from its owner (a credential_process AWS profile), then deploy again with that profile.';

const parseJson = (text: string): Record<string, unknown> | undefined => {
    try {
        const value: unknown = JSON.parse(text);
        return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined;
    } catch {
        return undefined;
    }
};

export const stderrLine = (stderr: string | undefined): string | undefined => {
    const lines = (stderr ?? '')
        .split(/\r?\n/)
        .map(line => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
    const last = lines[lines.length - 1];
    return last ? hideKeys(last).slice(0, STDERR_LINE_CHARS) : undefined;
};

const text = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);

export const loadProfileCredentials = async (
    profile: string,
    { env, home, runProcess = runCredentialProcess, now = Date.now }: CredentialOptions
): Promise<ProfileCredentials> => {
    if (!PROFILE_RE.test(profile)) {
        throw inputError(
            'bad-input',
            `"${profile}" is not an AWS profile name.\nPass the AWS profile of the access key.`
        );
    }
    const file = awsConfigPath(env, home);
    const config = parseAwsConfig(await readFile(file, 'utf8').catch(() => ''));
    const section = config.get(profile);
    if (!section) throw credentialError('no-profile', `profile ${profile} is not in the AWS config.\n${GRANT_HINT}`);
    const line = section.get('credential_process');
    if (!line) {
        throw credentialError(
            'not-a-grant-profile',
            `profile ${profile} does not get its keys from a credential_process.\n${STOP} only an access key issued for a DoU cloud (a credential_process profile) can deploy; ${GRANT_HINT}`
        );
    }
    let argv: string[];
    try {
        argv = splitCommand(line);
    } catch {
        argv = [];
    }
    if (!argv.length) {
        throw credentialError(
            'credential-process-failed',
            `profile ${profile} has a credential_process that cannot be read.\n${GRANT_HINT}`
        );
    }
    const result = await runProcess(argv, { env, timeoutMs: CREDENTIAL_PROCESS_TIMEOUT_MS });
    if (result.timedOut || result.code !== 0) {
        const what = result.timedOut
            ? `did not answer within ${CREDENTIAL_PROCESS_TIMEOUT_MS / 1000} s`
            : `ended with code ${result.code ?? 'none'}`;
        const said = stderrLine(result.stderr);
        throw credentialError(
            'credential-process-failed',
            `the credential_process of profile ${profile} ${what}${said ? `: ${said}` : '.'}\n${GRANT_HINT}`
        );
    }
    const out = parseJson(result.stdout);
    const accessKeyId = text(out?.['AccessKeyId']);
    const secretAccessKey = text(out?.['SecretAccessKey']);
    if (out?.['Version'] !== 1 || !accessKeyId || !secretAccessKey) {
        throw credentialError(
            'credential-process-failed',
            `the credential_process of profile ${profile} gave no usable keys.\n${GRANT_HINT}`
        );
    }
    const expiresAt = text(out['Expiration']);
    if (expiresAt && Number.isNaN(Date.parse(expiresAt))) {
        throw credentialError(
            'credential-process-failed',
            `the credential_process of profile ${profile} gave an expiry that is not a time.\n${GRANT_HINT}`
        );
    }
    if (expiresAt && Date.parse(expiresAt) <= now()) {
        throw credentialError('credentials-expired', `the keys of profile ${profile} have expired.\n${GRANT_HINT}`);
    }
    const sessionToken = text(out['SessionToken']);
    const region = text(section.get('region'));
    return {
        profile,
        accessKeyId,
        secretAccessKey,
        ...(sessionToken ? { sessionToken } : {}),
        ...(region ? { region } : {}),
        ...(expiresAt ? { expiresAt } : {}),
    };
};
