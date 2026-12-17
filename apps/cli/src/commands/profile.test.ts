import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { STAGE_FILE } from '../profile';
import type { ServiceHost } from '../service/host';
import { readName, writeDefault } from '../profile/folders';
import { runProfile } from './profile';
import type { ProfileDeps } from './profile';
import { profileArgs } from './profileArgs';

describe('dou profile arguments', () => {
    it('routes only a leading profile command', () => {
        expect(profileArgs(['profile', 'list', '--json'])).toEqual({ stage: 'prod', json: true, action: 'list' });
        expect(profileArgs(['--dev', 'profile', 'create', '--name', 'Ping B'])).toEqual({
            stage: 'dev',
            json: false,
            action: 'create',
            name: 'Ping B',
        });
        expect(profileArgs(['profile', 'rename', 'prod-2', 'Work', '--json'])).toMatchObject({
            action: 'rename',
            folder: 'prod-2',
            name: 'Work',
        });
        expect(profileArgs(['profile', 'delete', 'prod-3'])).toMatchObject({ action: 'delete', folder: 'prod-3' });
        expect(profileArgs(['--profile', '/x', 'serve'])).toBeNull();
        expect(profileArgs(['rooms', 'profile'])).toBeNull();
        expect(profileArgs([])).toBeNull();
    });

    it('takes a kind only on create', () => {
        expect(profileArgs(['profile', 'create', '--kind', 'mini-app', '--name', 'Pay'])).toEqual({
            stage: 'prod',
            json: false,
            action: 'create',
            name: 'Pay',
            kind: 'mini-app',
        });
    });

    it('answers a malformed profile command with usage', () => {
        for (const argv of [
            ['profile'],
            ['profile', 'list', 'x'],
            ['profile', 'rename', 'prod-2'],
            ['profile', 'delete'],
            ['profile', 'create', '--bogus'],
            ['profile', 'create', '--kind', 'plugin'],
            ['profile', 'list', '--kind', 'mini-app'],
            ['profile', 'create', '--kind'],
        ]) {
            expect(profileArgs(argv)?.action).toBe('usage');
        }
    });
});

describe('dou profile', () => {
    let home: string;
    let lines: string[];
    let errors: string[];
    const io = {
        out: (line: string) => lines.push(line),
        err: (line: string) => errors.push(line),
    };
    const deps = (overrides: Partial<ProfileDeps> = {}): ProfileDeps => ({
        studioDirs: async () => [],
        engineRuns: async () => false,
        remove: async dir => rmSync(dir, { recursive: true, force: true }),
        serviceServes: () => false,
        ...overrides,
    });
    const run = async (argv: string[], extra?: Partial<ProfileDeps>) => {
        lines = [];
        errors = [];
        const args = profileArgs(argv);
        if (!args) throw new Error('not routed');
        const code = await runProfile({ io, host: { home } as ServiceHost, ...args }, deps(extra));
        return { code, body: args.json && lines[0] ? JSON.parse(lines[0]) : null };
    };
    const dou = (name: string) => join(home, '.dou', name);

    beforeEach(() => {
        home = mkdtempSync(join(tmpdir(), 'dou-profile-cmd-'));
        mkdirSync(dou('dev'), { recursive: true });
    });
    afterEach(() => rmSync(home, { recursive: true, force: true }));

    it('creates numbered folders with a stage file and lists them', async () => {
        const created = await run(['--dev', 'profile', 'create', '--name', ' Ping  A ', '--json']);
        expect(created).toEqual({
            code: 0,
            body: { profile: 'dev-2', dir: dou('dev-2'), name: 'Ping A', kind: 'dou-web', default: false },
        });
        expect(readFileSync(join(dou('dev-2'), STAGE_FILE), 'utf8')).toBe('dev\n');
        await run(['--dev', 'profile', 'create', '--json']);
        mkdirSync(dou('dev-7'));
        writeFileSync(join(dou('dev-7'), STAGE_FILE), 'prod\n');
        const listed = await run(['--dev', 'profile', 'list', '--json']);
        expect(listed.body.profiles.map((entry: { profile: string }) => entry.profile)).toEqual([
            'dev',
            'dev-2',
            'dev-3',
        ]);
        expect(listed.body.profiles[0]).toMatchObject({ name: 'Default profile', default: true });
        expect((await run(['--dev', 'profile', 'create', '--json'])).body.profile).toBe('dev-4');
        const app = await run(['--dev', 'profile', 'create', '--kind', 'mini-app', '--json']);
        expect(app.body).toMatchObject({ profile: 'dev-5', kind: 'mini-app' });
        expect((await run(['--dev', 'profile', 'rename', 'dev-5', 'Pay', '--json'])).body).toMatchObject({
            name: 'Pay',
            kind: 'mini-app',
        });
    });

    it('renames by folder or path and clears the name with an empty one', async () => {
        await run(['--dev', 'profile', 'create', '--json']);
        expect((await run(['--dev', 'profile', 'rename', 'dev-2', 'Work\tPhone', '--json'])).body).toMatchObject({
            name: 'Work Phone',
            custom: true,
        });
        expect(readName(dou('dev-2'))).toBe('Work Phone');
        expect((await run(['--dev', 'profile', 'rename', dou('dev-2'), ' ', '--json'])).body).toMatchObject({
            name: 'Profile 2',
            custom: false,
        });
        const missing = await run(['--dev', 'profile', 'rename', 'dev-9', 'x', '--json']);
        expect(missing).toEqual({ code: 1, body: { error: expect.objectContaining({ code: 'unknown_profile' }) } });
    });

    it('deletes a numbered profile and keeps the hub refusals', async () => {
        await run(['--dev', 'profile', 'create', '--json']);
        await run(['--dev', 'profile', 'create', '--json']);
        await run(['--dev', 'profile', 'create', '--json']);
        const code = async (argv: string[], extra?: Partial<ProfileDeps>) => (await run(argv, extra)).body.error?.code;
        expect(await code(['--dev', 'profile', 'delete', 'dev', '--json'])).toBe('not_allowed');
        writeDefault(dou('dev'), dou('dev-2'));
        expect(await code(['--dev', 'profile', 'delete', 'dev-2', '--json'])).toBe('not_allowed');
        expect(
            await code(['--dev', 'profile', 'delete', 'dev-3', '--json'], { studioDirs: async () => [dou('dev-3')] })
        ).toBe('profile_running');
        expect(await code(['--dev', 'profile', 'delete', 'dev-3', '--json'], { engineRuns: async () => true })).toBe(
            'profile_running'
        );
        const served = await run(['--dev', 'profile', 'delete', 'dev-3', '--json'], { serviceServes: () => true });
        expect(served.body.error).toEqual({
            code: 'profile_running',
            message: `The background service runs dev-3. Stop it with dou --dev stop --profile ${dou('dev-3')} first.`,
        });
        mkdirSync(dou('dev-8'));
        writeFileSync(join(dou('dev-8'), STAGE_FILE), 'prod\n');
        expect(await code(['--dev', 'profile', 'delete', dou('dev-8'), '--json'])).toBe('not_allowed');
        expect(existsSync(dou('dev-8'))).toBe(true);
        expect((await run(['--dev', 'profile', 'delete', 'dev-4', '--json'])).body).toEqual({
            deleted: 'dev-4',
            dir: dou('dev-4'),
        });
        expect(existsSync(dou('dev-4'))).toBe(false);
        expect((await run(['--dev', 'profile', 'create', '--json'])).body.profile).toBe('dev-5');
    });

    it('does not give out the number of a deleted folder made before the mark existed', async () => {
        for (const name of ['dev-2', 'dev-3', 'dev-4']) mkdirSync(dou(name));
        await run(['--dev', 'profile', 'delete', 'dev-4', '--json']);
        expect((await run(['--dev', 'profile', 'create', '--json'])).body.profile).toBe('dev-5');
    });

    it('takes a name that looks like a switch after --name or --', async () => {
        await run(['--dev', 'profile', 'create', '--json']);
        expect(
            (await run(['--dev', 'profile', 'rename', dou('dev-2'), '--name', '--json', '--json'])).body
        ).toMatchObject({ name: '--json', custom: true });
        expect((await run(['--dev', 'profile', 'rename', '--json', 'dev-2', '--', '--Work'])).body).toMatchObject({
            name: '--Work',
        });
    });

    it('prints plain lines and usage without --json', async () => {
        await run(['--dev', 'profile', 'create', '--name', 'Ping']);
        expect(lines).toEqual([`dev-2: Ping  ${dou('dev-2')}`]);
        expect((await run(['profile', 'delete'])).code).toBe(2);
        expect(errors[0]).toContain('usage: dou [--dev] profile');
    });
});
