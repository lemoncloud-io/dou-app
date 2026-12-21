import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { splitCommand } from '../deploy/awsProfile';

import { AgentToolError } from '@chatic/agent-tools';

export const AWS_CREDENTIAL_METHOD = 'dou/aws-credential';

const ID_RE = /^[A-Za-z0-9_-]{1,56}$/;

export const grantProfileName = (cloudId: string, dev: boolean): string => `dou-${dev ? 'dev' : 'prod'}-${cloudId}`;

export const isGrantId = (value: unknown): value is string => typeof value === 'string' && ID_RE.test(value);

export interface GrantProfileTarget {
    cloudId: string;
    grantId: string;
    region: string;
}

export interface GrantProfileCommand {
    program: readonly string[];
    profileDir: string;
    dev: boolean;
}

export interface GrantProfileWriter {
    check(cloudId: string): Promise<void>;
    write(target: GrantProfileTarget): Promise<string>;
    grantOf(cloudId: string): Promise<string | undefined>;
}

const quoteWord = (word: string): string => {
    if (/^[A-Za-z0-9_./:@%+=,-]+$/.test(word)) return word;
    if (!word.includes("'")) return `'${word}'`;
    return `"${word.replace(/(["\\])/g, '\\$1')}"`;
};

export const credentialProcessLine = (
    { program, profileDir, dev }: GrantProfileCommand,
    cloudId: string,
    grantId: string
): string =>
    [
        ...program,
        'aws-credential',
        '--cloud',
        cloudId,
        '--grant',
        grantId,
        '--profile',
        profileDir,
        ...(dev ? ['--dev'] : []),
    ]
        .map(quoteWord)
        .join(' ');

const flagValue = (words: string[], flag: string): string | undefined => {
    const at = words.indexOf(flag);
    return at < 0 ? undefined : words[at + 1];
};

export const isOwnCredentialProcess = (
    line: string,
    cloudId: string,
    { profileDir, dev }: Pick<GrantProfileCommand, 'profileDir' | 'dev'>
): boolean => {
    let words: string[];
    try {
        words = splitCommand(line);
    } catch {
        return false;
    }
    return (
        words.includes('aws-credential') &&
        flagValue(words, '--cloud') === cloudId &&
        flagValue(words, '--profile') === profileDir &&
        words.includes('--dev') === dev
    );
};

const conflict = (name: string, file: string): AgentToolError =>
    new AgentToolError(
        'profile_conflict',
        `The AWS profile ${name} in ${file} was not made by this DoU profile, so it was left as it is. Remove that section or rename it, then try again.`
    );

interface Section {
    header: number;
    end: number;
}

const splitLines = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

const bare = (line: string): string => line.replace(/\r?\n$/, '');

const isHeader = (line: string): boolean => /^\s*\[/.test(line);

const findSection = (lines: string[], title: RegExp): Section | undefined => {
    const header = lines.findIndex(line => title.test(bare(line)));
    if (header < 0) return undefined;
    const next = lines.findIndex((line, index) => index > header && isHeader(line));
    return { header, end: next < 0 ? lines.length : next };
};

const keyLine = (lines: string[], section: Section, key: string): number =>
    lines.findIndex(
        (line, index) => index > section.header && index < section.end && new RegExp(`^${key}\\s*=`).test(line)
    );

const valueOf = (line: string): string =>
    bare(line)
        .replace(/^[^=]*=\s*/, '')
        .trim();

const configTitle = (name: string): RegExp => new RegExp(`^\\s*\\[\\s*profile\\s+${name}\\s*\\]\\s*$`);

const credentialsTitle = (name: string): RegExp => new RegExp(`^\\s*\\[\\s*${name}\\s*\\]\\s*$`);

const readText = (file: string): Promise<string | null> =>
    readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return null;
        throw error;
    });

export const updateConfigText = (
    text: string,
    name: string,
    region: string,
    command: string,
    isOwn: (line: string) => boolean
): string | null => {
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = splitLines(text);
    const section = findSection(lines, configTitle(name));
    const regionLine = `region = ${region}`;
    const commandLine = `credential_process = ${command}`;
    if (!section) {
        const lead = text === '' ? '' : text.endsWith('\n') ? eol : `${eol}${eol}`;
        return `${text}${lead}[profile ${name}]${eol}${regionLine}${eol}${commandLine}${eol}`;
    }
    const processAt = keyLine(lines, section, 'credential_process');
    const current = processAt < 0 ? undefined : lines[processAt];
    if (current === undefined || !isOwn(valueOf(current))) return null;
    const replace = (index: number, line: string): void => {
        const old = lines[index] ?? '';
        lines[index] = `${line}${old.slice(bare(old).length)}`;
    };
    replace(processAt, commandLine);
    const regionAt = keyLine(lines, section, 'region');
    if (regionAt >= 0) replace(regionAt, regionLine);
    else lines.splice(section.header + 1, 0, `${regionLine}${eol}`);
    return lines.join('');
};

const writeAtomic = async (file: string, text: string, mode: number): Promise<void> => {
    const staged = `${file}.dou-${process.pid}-${randomBytes(4).toString('hex')}.tmp`;
    try {
        await writeFile(staged, text, { mode });
        await chmod(staged, mode);
        await rename(staged, file);
    } catch (error) {
        await rm(staged, { force: true });
        throw error;
    }
};

export const createGrantProfileWriter = (
    command: GrantProfileCommand | (() => GrantProfileCommand),
    home: string = homedir()
): GrantProfileWriter => {
    const commandNow = (): GrantProfileCommand => (typeof command === 'function' ? command() : command);
    const dir = join(home, '.aws');
    const configFile = join(dir, 'config');
    const credentialsFile = join(dir, 'credentials');
    const shownConfig = '~/.aws/config';
    const configTarget = (): Promise<string> =>
        realpath(configFile).catch((error: NodeJS.ErrnoException) => {
            if (error.code === 'ENOENT') return configFile;
            throw error;
        });
    let tail: Promise<unknown> = Promise.resolve();
    const serial = <T>(work: () => Promise<T>): Promise<T> => {
        const run = tail.then(work, work);
        tail = run.catch(() => undefined);
        return run;
    };

    const checkCredentials = async (name: string): Promise<void> => {
        const text = await readText(credentialsFile);
        if (text !== null && findSection(splitLines(text), credentialsTitle(name))) {
            throw conflict(name, '~/.aws/credentials');
        }
    };

    const check = async (cloudId: string): Promise<void> => {
        if (!isGrantId(cloudId)) throw new AgentToolError('bad_params', 'cloudId must be a DoU cloud id');
        const own = commandNow();
        const name = grantProfileName(cloudId, own.dev);
        await checkCredentials(name);
        const text = (await readText(await configTarget())) ?? '';
        if (updateConfigText(text, name, 'x', 'x', line => isOwnCredentialProcess(line, cloudId, own)) === null) {
            throw conflict(name, shownConfig);
        }
    };

    const write = ({ cloudId, grantId, region }: GrantProfileTarget): Promise<string> =>
        serial(async () => {
            if (!isGrantId(cloudId) || !isGrantId(grantId) || !/^[a-z0-9-]{1,32}$/.test(region)) {
                throw new AgentToolError(
                    'bad_params',
                    'The cloud id, key id or region is not usable in an AWS profile.'
                );
            }
            const own = commandNow();
            const name = grantProfileName(cloudId, own.dev);
            await checkCredentials(name);
            await mkdir(dir, { recursive: true, mode: 0o700 });
            const target = await configTarget();
            const existing = await readText(target);
            const mode = existing === null ? 0o600 : (await stat(target)).mode & 0o777;
            const next = updateConfigText(
                existing ?? '',
                name,
                region,
                credentialProcessLine(own, cloudId, grantId),
                line => isOwnCredentialProcess(line, cloudId, own)
            );
            if (next === null) throw conflict(name, shownConfig);
            if (next !== existing) await writeAtomic(target, next, mode);
            return name;
        });

    const grantOf = async (cloudId: string): Promise<string | undefined> => {
        if (!isGrantId(cloudId)) return undefined;
        const own = commandNow();
        const text = await readText(await configTarget());
        if (text === null) return undefined;
        const lines = splitLines(text);
        const section = findSection(lines, configTitle(grantProfileName(cloudId, own.dev)));
        if (!section) return undefined;
        const at = keyLine(lines, section, 'credential_process');
        const line = at < 0 ? undefined : lines[at];
        if (line === undefined) return undefined;
        const value = valueOf(line);
        if (!isOwnCredentialProcess(value, cloudId, own)) return undefined;
        const grantId = flagValue(splitCommand(value), '--grant');
        return isGrantId(grantId) ? grantId : undefined;
    };

    return { check, write, grantOf };
};
