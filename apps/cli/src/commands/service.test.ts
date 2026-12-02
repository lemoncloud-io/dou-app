import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { CommandContext } from '../cli';
import type { ServiceHost } from '../service/host';
import { renderPlist } from '../service/launchd';
import type { Exec } from '../service/launchd';
import type { Prompter } from '../tty/prompt';
import { startCommand } from './start';
import { stopCommand } from './stop';
import { uninstallCommand } from './uninstall';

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
        if (verb === 'print') return { code: loaded.has(label) ? 0 : 113, stdout: '', stderr: '' };
        if (verb === 'bootout') loaded.delete(label);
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

const prompterAnswering = (answer: string): Prompter => ({ ask: jest.fn(async () => answer), close: jest.fn() });

const noRegistrations = {
    home: '/nonexistent',
    platform: 'linux' as NodeJS.Platform,
    exists: () => false,
    read: () => null,
    exec: async () => ({ code: 127, stdout: '', stderr: '' }),
};

describe('service commands', () => {
    const roots: string[] = [];
    afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })));

    it('start refuses outside macOS', async () => {
        const s = setup();
        roots.push(s.root);
        await expect(startCommand(s.context(), { ...s.host, platform: 'linux' })).resolves.toBe(2);
        expect(s.err).toEqual(['dou start runs on macOS only; run dou serve in the foreground']);
        expect(s.calls).toEqual([]);
    });

    it('start writes the plist and bootstraps it', async () => {
        const s = setup();
        roots.push(s.root);
        await expect(startCommand(s.context(), s.host)).resolves.toBe(0);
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
        ]);
        expect(s.out).toEqual([JSON.stringify({ started: true, label: 'io.chatic.dou.prod', plist: s.plist })]);
    });

    it('start boots out a loaded agent before bootstrapping again', async () => {
        const s = setup(new Set(['io.chatic.dou.prod']));
        roots.push(s.root);
        await expect(startCommand(s.context(), s.host)).resolves.toBe(0);
        expect(s.calls).toEqual([
            [LAUNCHCTL, ['print', 'gui/501/io.chatic.dou.prod']],
            [LAUNCHCTL, ['bootout', 'gui/501/io.chatic.dou.prod']],
            [LAUNCHCTL, ['bootstrap', 'gui/501', s.plist]],
        ]);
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
        await expect(startCommand(s.context(), s.host)).resolves.toBe(0);
        expect(existsSync(old)).toBe(false);
        expect(s.err).toEqual([`Replaced ${old}, which served the same profile.`]);
        expect(s.calls).toEqual([
            [LAUNCHCTL, ['bootout', 'gui/501/local.dou-prod-agent']],
            [LAUNCHCTL, ['print', 'gui/501/io.chatic.dou.prod']],
            [LAUNCHCTL, ['bootstrap', 'gui/501', s.plist]],
        ]);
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

    it('stop boots out and removes the plist, and is idempotent', async () => {
        const s = setup(new Set(['io.chatic.dou.prod']));
        roots.push(s.root);
        mkdirSync(s.agents, { recursive: true });
        writeFileSync(s.plist, 'x');
        await expect(stopCommand(s.context(), s.host)).resolves.toBe(0);
        await expect(stopCommand(s.context(), s.host)).resolves.toBe(0);
        expect(existsSync(s.plist)).toBe(false);
        expect(s.calls).toEqual([
            [LAUNCHCTL, ['print', 'gui/501/io.chatic.dou.prod']],
            [LAUNCHCTL, ['bootout', 'gui/501/io.chatic.dou.prod']],
            [LAUNCHCTL, ['print', 'gui/501/io.chatic.dou.prod']],
        ]);
        expect(s.out).toEqual([JSON.stringify({ stopped: true }), JSON.stringify({ stopped: true })]);
    });

    it('stop leaves a marker that keeps DoU stopped, and start removes it', async () => {
        const s = setup();
        roots.push(s.root);
        await expect(stopCommand(s.context(), s.host)).resolves.toBe(0);
        expect(existsSync(join(s.profile, 'stopped'))).toBe(true);
        expect(s.err.at(-1)).toContain('stays stopped until you run dou start');
        await expect(startCommand(s.context(), s.host)).resolves.toBe(0);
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
