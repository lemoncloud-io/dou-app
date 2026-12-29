import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import type { CommandContext } from '../cli';
import type { EngineOwner, EngineRecord } from '../engine/record';
import type { ServiceHost } from '../service/host';
import { renderPlist } from '../service/launchd';
import { decodeTask, encodeTask, renderTask, taskFile } from '../service/windows';
import type { Exec } from '../service/launchd';
import type { Prompter } from '../tty/prompt';
import { startCommand } from './start';
import { stopCommand } from './stop';
import { uninstallCommand } from './uninstall';

const posix = process.platform === 'win32' ? describe.skip : describe;

const LAUNCHCTL = '/bin/launchctl';

const setup = (loaded: Set<string> = new Set()) => {
    const root = mkdtempSync(join(tmpdir(), 'dou-service-'));
    const home = join(root, 'home');
    const profile = join(root, 'profile');
    mkdirSync(home);
    const calls: [string, string[]][] = [];
    const exec: Exec = async (file, args) => {
        calls.push([file, args]);
        const [verb, target = ''] = args;
        const label = target.split('/').pop() ?? '';
        if (verb === 'print') {
            return loaded.has(label)
                ? { code: 0, stdout: '\tstate = running\n\tpid = 42\n', stderr: '' }
                : { code: 113, stdout: '', stderr: '' };
        }
        if (verb === 'bootout') loaded.delete(label);
        if (verb === 'bootstrap') loaded.add(basename(args[2] ?? '', '.plist'));
        return { code: 0, stdout: '', stderr: '' };
    };
    const host: ServiceHost = {
        platform: 'darwin',
        home,
        uid: 501,
        exec,
        execPath: '/Applications/DoU.app/Contents/MacOS/dou',
        argv1: undefined,
    };
    const out: string[] = [];
    const err: string[] = [];
    const context = (prompter?: Prompter): CommandContext =>
        ({
            io: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) },
            profile,
            stage: 'prod',
            ...(prompter ? { prompter } : {}),
        }) as unknown as CommandContext;
    const agents = join(home, 'Library', 'LaunchAgents');
    const plist = join(agents, 'io.chatic.dou.prod.plist');
    return { root, home, profile, calls, host, out, err, context, agents, plist };
};

const engineOf =
    (pid: number, startedBy: EngineOwner = 'terminal') =>
    async (): Promise<EngineRecord> => ({ pid, startedBy, startedAt: '', stage: 'prod', version: '' });

const prompterAnswering = (answer: string): Prompter => ({ ask: jest.fn(async () => answer), close: jest.fn() });

const noRegistrations = {
    home: '/nonexistent',
    platform: 'linux' as NodeJS.Platform,
    exists: () => false,
    read: () => null,
    exec: async () => ({ code: 127, stdout: '', stderr: '' }),
};

posix('service commands', () => {
    const roots: string[] = [];
    afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })));

    it('start refuses outside macOS and Windows', async () => {
        const s = setup();
        roots.push(s.root);
        await expect(startCommand(s.context(), { ...s.host, platform: 'linux' })).resolves.toBe(2);
        expect(s.err).toEqual(['dou start runs on macOS and Windows only; run dou serve in the foreground']);
        expect(s.calls).toEqual([]);
    });

    it('start writes the plist and bootstraps it', async () => {
        const s = setup();
        roots.push(s.root);
        await expect(startCommand(s.context(), s.host, engineOf(42))).resolves.toBe(0);
        expect(readFileSync(s.plist, 'utf8')).toBe(
            renderPlist({
                label: 'io.chatic.dou.prod',
                program: ['/Applications/DoU.app/Contents/MacOS/dou'],
                profile: s.profile,
                stage: 'prod',
                logFile: join(s.profile, 'logs', 'cli.log'),
            })
        );
        expect(statSync(s.plist).mode & 0o777).toBe(0o644);
        expect(existsSync(join(s.profile, 'logs'))).toBe(true);
        expect(s.calls).toEqual([
            [LAUNCHCTL, ['print', 'gui/501/io.chatic.dou.prod']],
            [LAUNCHCTL, ['bootstrap', 'gui/501', s.plist]],
            [LAUNCHCTL, ['print', 'gui/501/io.chatic.dou.prod']],
        ]);
        expect(s.out).toEqual([JSON.stringify({ started: true, label: 'io.chatic.dou.prod', plist: s.plist })]);
    });

    it('start boots out a loaded agent before bootstrapping again', async () => {
        const s = setup(new Set(['io.chatic.dou.prod']));
        roots.push(s.root);
        await expect(startCommand(s.context(), s.host, engineOf(42))).resolves.toBe(0);
        expect(s.calls).toEqual([
            [LAUNCHCTL, ['print', 'gui/501/io.chatic.dou.prod']],
            [LAUNCHCTL, ['bootout', 'gui/501/io.chatic.dou.prod']],
            [LAUNCHCTL, ['print', 'gui/501/io.chatic.dou.prod']],
            [LAUNCHCTL, ['bootstrap', 'gui/501', s.plist]],
            [LAUNCHCTL, ['print', 'gui/501/io.chatic.dou.prod']],
        ]);
    });

    it('start loads the new agent only once the old one is gone', async () => {
        const s = setup();
        roots.push(s.root);
        let printsUntilGone = Infinity;
        const exec: Exec = async (_file, [verb]) => {
            if (verb === 'bootout') printsUntilGone = 2;
            if (verb === 'print') {
                const code = printsUntilGone > 0 ? 0 : 113;
                printsUntilGone -= 1;
                return { code, stdout: '', stderr: '' };
            }
            if (verb === 'bootstrap' && printsUntilGone >= 0) {
                return { code: 5, stdout: '', stderr: 'Bootstrap failed: 5: Input/output error' };
            }
            return { code: 0, stdout: '', stderr: '' };
        };
        await expect(startCommand(s.context(), { ...s.host, exec }, async () => null)).resolves.toBe(0);
        expect(s.err).toEqual([
            'The background service is loaded but does not answer yet. See logs/cli.log in the profile.',
        ]);
        expect(JSON.parse(s.out[0] ?? '')).toMatchObject({ started: true, answering: false });
    });

    it('start replaces another agent that serves the same profile', async () => {
        const s = setup();
        roots.push(s.root);
        mkdirSync(s.agents, { recursive: true });
        const old = join(s.agents, 'local.dou-prod-agent.plist');
        writeFileSync(
            old,
            renderPlist({
                label: 'local.dou-prod-agent',
                program: ['/x/dou'],
                profile: s.profile,
                stage: 'prod',
                logFile: '/l',
            })
        );
        await expect(startCommand(s.context(), s.host, engineOf(42))).resolves.toBe(0);
        expect(existsSync(old)).toBe(false);
        expect(s.err).toEqual([`Replaced ${old}, which served the same profile.`]);
        expect(s.calls).toEqual([
            [LAUNCHCTL, ['bootout', 'gui/501/local.dou-prod-agent']],
            [LAUNCHCTL, ['print', 'gui/501/local.dou-prod-agent']],
            [LAUNCHCTL, ['print', 'gui/501/io.chatic.dou.prod']],
            [LAUNCHCTL, ['bootstrap', 'gui/501', s.plist]],
            [LAUNCHCTL, ['print', 'gui/501/io.chatic.dou.prod']],
        ]);
    });

    it('start changes no plist when a running agent does not stop in time', async () => {
        const s = setup();
        roots.push(s.root);
        mkdirSync(s.agents, { recursive: true });
        const old = join(s.agents, 'local.dou-prod-agent.plist');
        const program = ['/x/dou'];
        writeFileSync(
            old,
            renderPlist({ label: 'local.dou-prod-agent', program, profile: s.profile, stage: 'prod', logFile: '/l' })
        );
        const verbs: string[] = [];
        const exec: Exec = async (_file, [verb = '']) => {
            verbs.push(verb);
            return { code: 0, stdout: '', stderr: '' };
        };
        await expect(startCommand(s.context(), { ...s.host, exec, unloadWaitMs: 0 })).resolves.toBe(1);
        expect(s.err).toEqual([
            'The running service local.dou-prod-agent did not stop in time. Run the same command again in a moment.',
        ]);
        expect(existsSync(old)).toBe(true);
        expect(existsSync(s.plist)).toBe(false);
        expect(verbs).not.toContain('bootstrap');
    });

    it.each([
        [
            'studio' as const,
            'DoU Studio runs its own engine for this profile. Quit DoU Studio and the background service takes over by itself, then open Studio again.',
        ],
        [
            'terminal' as const,
            'Another dou (pid 7) serves this profile. The background service takes over by itself once that one stops.',
        ],
    ])('start says so when an engine of %s keeps the profile', async (owner, line) => {
        const s = setup();
        roots.push(s.root);
        await expect(startCommand(s.context(), s.host, engineOf(7, owner))).resolves.toBe(1);
        expect(s.err).toEqual([line]);
        expect(s.out).toEqual([JSON.stringify({ started: false, label: 'io.chatic.dou.prod', plist: s.plist })]);
    });

    it('start refuses a translocated app and writes nothing', async () => {
        const s = setup();
        roots.push(s.root);
        const host = { ...s.host, execPath: '/private/var/folders/a/AppTranslocation/B/d/DoU.app/Contents/MacOS/dou' };
        await expect(startCommand(s.context(), host)).resolves.toBe(1);
        expect(s.err).toEqual(['Move the app to Applications and open it again; it is running from a temporary copy.']);
        expect(existsSync(s.plist)).toBe(false);
        expect(s.calls).toEqual([]);
    });

    it('start reports a failed bootstrap', async () => {
        const s = setup();
        roots.push(s.root);
        const exec: Exec = async (_file, args) =>
            args[0] === 'bootstrap'
                ? { code: 5, stdout: '', stderr: 'Bootstrap failed: 5: Input/output error\n' }
                : { code: 113, stdout: '', stderr: '' };
        await expect(startCommand(s.context(), { ...s.host, exec })).resolves.toBe(1);
        expect(s.err).toEqual(['launchctl bootstrap failed: Bootstrap failed: 5: Input/output error']);
    });

    it('stop boots out and removes the plist serving the profile, and is idempotent', async () => {
        const s = setup(new Set(['io.chatic.dou.prod']));
        roots.push(s.root);
        mkdirSync(s.agents, { recursive: true });
        writeFileSync(s.plist, `<string>${s.profile}</string>`);
        await expect(stopCommand(s.context(), s.host)).resolves.toBe(0);
        await expect(stopCommand(s.context(), s.host)).resolves.toBe(0);
        expect(existsSync(s.plist)).toBe(false);
        expect(s.calls).toEqual([
            [LAUNCHCTL, ['print', 'gui/501/io.chatic.dou.prod']],
            [LAUNCHCTL, ['bootout', 'gui/501/io.chatic.dou.prod']],
        ]);
        expect(s.out).toEqual([
            JSON.stringify({ stopped: true, service: true, engine: 'none' }),
            JSON.stringify({ stopped: true, service: false, engine: 'none' }),
        ]);
    });

    it('stop leaves the background service of another profile running', async () => {
        const s = setup(new Set(['io.chatic.dou.prod']));
        roots.push(s.root);
        mkdirSync(s.agents, { recursive: true });
        writeFileSync(s.plist, '<string>/elsewhere/prod</string>');
        await expect(stopCommand(s.context(), s.host)).resolves.toBe(0);
        expect(existsSync(s.plist)).toBe(true);
        expect(s.calls).toEqual([]);
        expect(existsSync(join(s.profile, 'stopped'))).toBe(true);
    });

    it('stop leaves a marker that keeps DoU stopped, and start removes it', async () => {
        const s = setup();
        roots.push(s.root);
        await expect(stopCommand(s.context(), s.host)).resolves.toBe(0);
        expect(existsSync(join(s.profile, 'stopped'))).toBe(true);
        expect(s.err.at(-1)).toContain('profile_start');
        await expect(startCommand(s.context(), s.host, engineOf(42))).resolves.toBe(0);
        expect(existsSync(join(s.profile, 'stopped'))).toBe(false);
    });

    it('stop and start keep working on a platform with no background service', async () => {
        const s = setup();
        roots.push(s.root);
        const linux = { ...s.host, platform: 'linux' as NodeJS.Platform };
        await expect(stopCommand(s.context(), linux)).resolves.toBe(0);
        expect(existsSync(join(s.profile, 'stopped'))).toBe(true);
        await expect(startCommand(s.context(), linux)).resolves.toBe(2);
        expect(existsSync(join(s.profile, 'stopped'))).toBe(false);
    });

    it('uninstall refuses without a terminal', async () => {
        const s = setup();
        roots.push(s.root);
        await expect(uninstallCommand(s.context(), s.host)).resolves.toBe(1);
        expect(s.err).toEqual(['dou uninstall needs a terminal.']);
        expect(s.calls).toEqual([]);
    });

    it('uninstall stops the agent and keeps the profile unless told yes', async () => {
        const s = setup();
        roots.push(s.root);
        mkdirSync(s.profile);
        const prompter = prompterAnswering('');
        const context = { ...s.context(prompter), connectEnv: noRegistrations };
        await expect(uninstallCommand(context, s.host)).resolves.toBe(0);
        expect(prompter.ask).toHaveBeenCalledWith(`Delete the profile folder ${s.profile}? (y/N) `);
        expect(existsSync(s.profile)).toBe(true);
        expect(s.calls).toEqual([]);
    });

    it('uninstall deletes the profile on yes', async () => {
        const s = setup();
        roots.push(s.root);
        mkdirSync(s.profile);
        const context = { ...s.context(prompterAnswering(' Yes ')), connectEnv: noRegistrations };
        await expect(uninstallCommand(context, s.host)).resolves.toBe(0);
        expect(existsSync(s.profile)).toBe(false);
        expect(s.out).toEqual([
            JSON.stringify({ uninstalled: true, stopped: false, removed: [], profileDeleted: true }),
        ]);
    });
});

describe('service commands on Windows', () => {
    const roots: string[] = [];
    afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })));

    const NAME = 'io.chatic.dou.prod';
    const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';

    const windows = (
        answer: (file: string, args: string[]) => { code: number; stderr?: string } = () => ({ code: 0 })
    ) => {
        const root = mkdtempSync(join(tmpdir(), 'dou-win-'));
        roots.push(root);
        const home = join(root, 'home');
        const profile = join(root, 'profile');
        mkdirSync(home);
        const calls: [string, string[]][] = [];
        const launched: string[] = [];
        const exec: Exec = async (file, args) => {
            calls.push([file, args]);
            const { code, stderr = '' } = answer(file, args);
            return { code, stdout: '', stderr };
        };
        const host: ServiceHost = {
            platform: 'win32',
            home,
            uid: 0,
            exec,
            execPath: 'C:\\Program Files\\DoU\\dou.exe',
            argv1: undefined,
            user: 'PC\\u',
            launch: command => launched.push(command),
        };
        const out: string[] = [];
        const err: string[] = [];
        const context = (prompter?: Prompter): CommandContext =>
            ({
                io: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) },
                profile,
                stage: 'prod',
                ...(prompter ? { prompter } : {}),
            }) as unknown as CommandContext;
        return { home, profile, calls, launched, host, out, err, context, file: taskFile(home, 'prod') };
    };

    const verbs = (calls: [string, string[]][]) => calls.map(([file, args]) => `${file} ${args[0]}`);

    it('start writes the task file, creates the task and runs it', async () => {
        const w = windows();
        await expect(startCommand(w.context(), w.host)).resolves.toBe(0);
        const xml = decodeTask(readFileSync(w.file));
        expect(xml).toContain('<LogonTrigger>');
        expect(xml).toContain(`<Description>DoU engine for ${w.profile}</Description>`);
        expect(xml).toContain(`--profile ${w.profile} --log-file ${join(w.profile, 'logs', 'cli.log')} serve`);
        expect(existsSync(join(w.profile, 'logs'))).toBe(true);
        expect(verbs(w.calls)).toEqual([
            'schtasks.exe /Delete',
            'reg.exe delete',
            'schtasks.exe /Create',
            'schtasks.exe /Run',
        ]);
        expect(w.calls[2]).toEqual(['schtasks.exe', ['/Create', '/TN', NAME, '/XML', w.file, '/F']]);
        expect(w.launched).toEqual([]);
        expect(w.out).toEqual([JSON.stringify({ started: true, label: NAME, task: w.file, via: 'task' })]);
    });

    it('start falls back to the Run key when Task Scheduler refuses, and starts the engine now', async () => {
        const w = windows((file, args) =>
            file === 'schtasks.exe' && args[0] === '/Create'
                ? { code: 1, stderr: 'ERROR: Access is denied.' }
                : { code: 0 }
        );
        await expect(startCommand(w.context(), w.host)).resolves.toBe(0);
        const add = w.calls.find(([file, args]) => file === 'reg.exe' && args[0] === 'add');
        expect(add?.[1].slice(0, 7)).toEqual(['add', RUN_KEY, '/v', NAME, '/t', 'REG_EXPAND_SZ', '/d']);
        expect(add?.[1][7]).toMatch(/^"%SystemRoot%\\System32\\conhost\.exe" --headless /);
        expect(w.launched).toHaveLength(1);
        expect(w.launched[0]).toBe(
            `--headless "C:\\Program Files\\DoU\\dou.exe" --profile ${w.profile} --log-file ${join(w.profile, 'logs', 'cli.log')} serve`
        );
        expect(w.err.at(-1)).toContain('schtasks /Create failed: ERROR: Access is denied.');
        expect(w.out).toEqual([JSON.stringify({ started: true, label: NAME, task: w.file, via: 'run-key' })]);
    });

    it('start reports when neither Task Scheduler nor the Run key takes it', async () => {
        const w = windows((file, args) =>
            args[0] === '/Create' || args[0] === 'add' ? { code: 1, stderr: 'no' } : { code: 0 }
        );
        await expect(startCommand(w.context(), w.host)).resolves.toBe(1);
        expect(w.err).toEqual(['schtasks /Create failed: no; reg add failed: no']);
    });

    it('start replaces the task of the other stage that served the same profile', async () => {
        const w = windows();
        const other = taskFile(w.home, 'dev');
        mkdirSync(join(w.home, 'AppData', 'Local', 'DoU', 'service'), { recursive: true });
        writeFileSync(
            other,
            encodeTask(
                renderTask({
                    stage: 'dev',
                    user: 'PC\\u',
                    program: ['C:\\d.exe'],
                    profile: w.profile,
                    logFile: 'C:\\l',
                    start: new Date(),
                })
            )
        );
        await expect(startCommand(w.context(), w.host)).resolves.toBe(0);
        expect(existsSync(other)).toBe(false);
        expect(w.calls[0]).toEqual(['schtasks.exe', ['/Delete', '/TN', 'io.chatic.dou.dev', '/F']]);
        expect(w.err).toEqual([`Replaced ${other}, which served the same profile.`]);
    });

    it('stop ends and deletes the task, removes the Run entry, kills the engine and leaves the marker', async () => {
        const w = windows();
        await startCommand(w.context(), w.host);
        writeFileSync(join(w.profile, 'service.pid'), '4242\n');
        w.calls.splice(0);
        await expect(stopCommand(w.context(), w.host)).resolves.toBe(0);
        expect(verbs(w.calls)).toEqual([
            'schtasks.exe /End',
            'schtasks.exe /Delete',
            'reg.exe delete',
            'powershell.exe -NoProfile',
        ]);
        expect(w.calls[3]?.[1].at(-1)).toContain('ProcessId=4242');
        expect(existsSync(join(w.profile, 'service.pid'))).toBe(false);
        expect(existsSync(w.file)).toBe(false);
        expect(existsSync(join(w.profile, 'stopped'))).toBe(true);
    });

    it('uninstall stops the task that serves the profile', async () => {
        const w = windows();
        await startCommand(w.context(), w.host);
        const context = { ...w.context(prompterAnswering('')), connectEnv: noRegistrations };
        await expect(uninstallCommand(context, w.host)).resolves.toBe(0);
        expect(existsSync(w.file)).toBe(false);
        expect(w.out.at(-1)).toBe(
            JSON.stringify({ uninstalled: true, stopped: true, removed: [], profileDeleted: false })
        );
    });
});
