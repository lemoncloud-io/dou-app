import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve, win32 } from 'node:path';

import type { Stage } from '../stage/presets';

export interface ExecResult {
    code: number;
    stdout: string;
    stderr: string;
}

export type Exec = (file: string, args: string[]) => Promise<ExecResult>;

export const TRANSLOCATED_MESSAGE =
    'Move the app to Applications and open it again; it is running from a temporary copy.';

const LAUNCHCTL = '/bin/launchctl';

export const serviceLabel = (stage: Stage): string => `io.chatic.dou.${stage}`;

export const launchAgentsDir = (home: string): string => join(home, 'Library', 'LaunchAgents');

export const plistPath = (home: string, stage: Stage): string =>
    join(launchAgentsDir(home), `${serviceLabel(stage)}.plist`);

export const startedByLaunchd = (env: Record<string, string | undefined>, stage: Stage): boolean =>
    env.XPC_SERVICE_NAME === serviceLabel(stage);

export const labelOfPlist = (file: string): string => basename(file, '.plist');

const cellarPrefix = (path: string): string | null => {
    const index = path.indexOf('/Cellar/');
    return index < 0 ? null : path.slice(0, index);
};

const isNode = (execPath: string): boolean => /^node(\d+)?(\.exe)?$/.test(basename(execPath));

const stableNode = (execPath: string): string => {
    const prefix = cellarPrefix(execPath);
    return prefix === null ? resolve(execPath) : join(prefix, 'bin', 'node');
};

export const TEMPORARY_NODE_MESSAGE =
    'This node.exe is a per-shell link (fnm) that is gone after a restart; run dou from the DoU app or a node installed for good.';

const stableWindowsProgram = (execPath: string, argv1: string | undefined): string[] => {
    if (/[\\/]fnm_multishells[\\/]/i.test(execPath)) throw new Error(TEMPORARY_NODE_MESSAGE);
    const node = /^node(\d+)?\.exe$/i.test(win32.basename(execPath));
    if (argv1 !== undefined && node && /main\.m?js$/i.test(argv1)) {
        return [win32.resolve(execPath), win32.resolve(argv1)];
    }
    return [win32.resolve(execPath)];
};

export const stableProgram = (
    execPath: string,
    argv1: string | undefined,
    platform: NodeJS.Platform = process.platform
): string[] => {
    if (platform === 'win32') return stableWindowsProgram(execPath, argv1);
    if ([execPath, argv1 ?? ''].some(path => path.includes('/AppTranslocation/'))) {
        throw new Error(TRANSLOCATED_MESSAGE);
    }
    const script = argv1 !== undefined && argv1.endsWith('main.mjs') && isNode(execPath) ? argv1 : null;
    if (script !== null) {
        const scriptPrefix = cellarPrefix(script);
        if (scriptPrefix !== null) return [join(scriptPrefix, 'bin', 'dou')];
        return [stableNode(execPath), resolve(script)];
    }
    if (execPath.includes('.app/Contents/')) return [execPath];
    const prefix = cellarPrefix(execPath);
    if (prefix !== null) return [join(prefix, 'bin', 'dou')];
    return [execPath];
};

export const xmlEscape = (text: string): string =>
    text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

export interface PlistInput {
    label: string;
    program: string[];
    profile: string;
    stage: Stage;
    logFile: string;
}

export const programArguments = ({ program, profile, stage }: Omit<PlistInput, 'label' | 'logFile'>): string[] => [
    ...program,
    '--profile',
    profile,
    ...(stage === 'dev' ? ['--dev'] : []),
    'serve',
];

const stringTag = (value: string): string => `<string>${xmlEscape(value)}</string>`;

export const renderPlist = (input: PlistInput): string =>
    [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
        '<plist version="1.0">',
        '<dict>',
        '    <key>Label</key>',
        `    ${stringTag(input.label)}`,
        '    <key>ProgramArguments</key>',
        '    <array>',
        ...programArguments(input).map(argument => `        ${stringTag(argument)}`),
        '    </array>',
        '    <key>RunAtLoad</key>',
        '    <true/>',
        '    <key>KeepAlive</key>',
        '    <true/>',
        '    <key>StandardOutPath</key>',
        `    ${stringTag(input.logFile)}`,
        '    <key>StandardErrorPath</key>',
        `    ${stringTag(input.logFile)}`,
        '</dict>',
        '</plist>',
        '',
    ].join('\n');

export const findPlistsForProfile = (dir: string, profile: string): string[] => {
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
        .filter(name => name.endsWith('.plist'))
        .map(name => join(dir, name))
        .filter(file => {
            let content: string;
            try {
                content = readFileSync(file, 'utf8');
            } catch {
                return false;
            }
            return content.includes(stringTag('--profile')) && content.includes(stringTag(profile));
        })
        .sort();
};

export const execFileRunner: Exec = (file, args) =>
    new Promise(done => {
        execFile(file, args, { encoding: 'utf8', windowsHide: true }, (error, stdout, stderr) => {
            const code = error === null ? 0 : typeof error.code === 'number' ? error.code : 1;
            done({ code, stdout, stderr: error !== null && stderr === '' ? error.message : stderr });
        });
    });

export const bootstrap = (exec: Exec, uid: number, plist: string): Promise<ExecResult> =>
    exec(LAUNCHCTL, ['bootstrap', `gui/${uid}`, plist]);

export const bootout = (exec: Exec, uid: number, label: string): Promise<ExecResult> =>
    exec(LAUNCHCTL, ['bootout', `gui/${uid}/${label}`]);

export const isLoaded = async (exec: Exec, uid: number, label: string): Promise<boolean> =>
    (await exec(LAUNCHCTL, ['print', `gui/${uid}/${label}`])).code === 0;

export const launchdPid = async (exec: Exec, uid: number, label: string): Promise<number | null> => {
    const { code, stdout } = await exec(LAUNCHCTL, ['print', `gui/${uid}/${label}`]);
    const pid = code === 0 ? /^\s*pid = (\d+)$/m.exec(stdout)?.[1] : undefined;
    return pid === undefined ? null : Number(pid);
};

const UNLOAD_WAIT_MS = 25_000;

export const unload = async (
    exec: Exec,
    uid: number,
    label: string,
    { waitMs = UNLOAD_WAIT_MS, everyMs = 100 }: { waitMs?: number; everyMs?: number } = {}
): Promise<{ gone: boolean; stderr: string }> => {
    const { stderr } = await bootout(exec, uid, label);
    const deadline = Date.now() + waitMs;
    while (await isLoaded(exec, uid, label)) {
        if (Date.now() >= deadline) return { gone: false, stderr: stderr.trim() };
        await new Promise(resolve => setTimeout(resolve, everyMs));
    }
    return { gone: true, stderr: '' };
};

export const servesProfile = (plist: string, profile: string): boolean => {
    try {
        return readFileSync(plist, 'utf8').includes(`<string>${xmlEscape(profile)}</string>`);
    } catch {
        return false;
    }
};

export const programToRun = (
    given: readonly string[] | undefined,
    execPath: string,
    argv1: string | undefined,
    platform: NodeJS.Platform = process.platform
): string[] => {
    if (!given) return stableProgram(execPath, argv1, platform);
    if (given.some(part => part.includes('/AppTranslocation/'))) throw new Error(TRANSLOCATED_MESSAGE);
    return [...given];
};
