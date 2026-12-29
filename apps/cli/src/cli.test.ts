import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

import { initAppRuntime, resetRuntimeEngine } from '@chatic/runtime/api';
import type { RuntimeEngine } from '@chatic/runtime/engine';

import { bootNode } from './boot';
import type { Boot } from './boot';
import { runCli } from './cli';
import { listenMcp } from './mcp/socket';
import { launchAgentsDir, plistPath, renderPlist } from './service/launchd';

const pairNode = jest.fn();
jest.mock('@chatic/host-node', () => ({
    ...jest.requireActual('@chatic/host-node'),
    pairNode: (o: unknown) => pairNode(o),
}));

const phoneLogin = jest.fn();
jest.mock('./login/phone', () => ({
    ...jest.requireActual('./login/phone'),
    phoneLogin: (input: unknown) => phoneLogin(input),
}));

const listSites = jest.fn();
const enterSite = jest.fn();
jest.mock('./sites', () => ({
    listSites: (signal?: AbortSignal) => listSites(signal),
    enterSite: (siteId: string, signal?: AbortSignal) => enterSite(siteId, signal),
}));

const snapshot = {
    auth: { isAuthenticated: true },
    context: {
        activeServer: { kind: 'cloud', cloudId: 'cloud-9', siteId: 's1', backend: 'b', wss: 'w' },
        identity: { userId: 'u1', delegatorId: 'd1' },
    },
    pairing: { cloudIds: ['cloud-9', 'cloud-2'], cloudNames: { 'cloud-9': 'Nine' } },
};

const harness = () => {
    const out: string[] = [];
    const err: string[] = [];
    const stop = jest.fn(async () => undefined);
    const boot: Boot = jest.fn(async () => ({ stop }));
    const service = {
        platform: 'linux' as NodeJS.Platform,
        home: '/nonexistent',
        uid: 0,
        exec: jest.fn(async () => ({ code: 1, stdout: '', stderr: '' })),
        execPath: '/nonexistent/dou',
        argv1: undefined,
    };
    return {
        out,
        err,
        stop,
        boot,
        service,
        connectEnv: {
            home: '/nonexistent',
            platform: 'linux' as NodeJS.Platform,
            exists: () => false,
            read: () => null,
            exec: jest.fn(async () => ({ code: 127, stdout: '', stderr: '' })),
        },
        io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l) },
    };
};

describe('dou commands', () => {
    const serverBefore = process.env.VITE_DOU_ENDPOINT;
    afterAll(() => {
        if (serverBefore === undefined) delete process.env.VITE_DOU_ENDPOINT;
        else process.env.VITE_DOU_ENDPOINT = serverBefore;
    });
    beforeEach(() => {
        process.env.VITE_DOU_ENDPOINT = 'https://relay.test';
        initAppRuntime({ session: { snapshot: () => snapshot } } as unknown as RuntimeEngine);
    });
    afterEach(() => {
        resetRuntimeEngine();
        pairNode.mockReset();
        phoneLogin.mockReset();
        listSites.mockReset();
        enterSite.mockReset();
    });

    it('whoami prints the account and active server as JSON', async () => {
        const h = harness();
        await expect(runCli(['whoami'], h)).resolves.toBe(0);
        expect(JSON.parse(h.out[0])).toEqual({
            signedIn: true,
            userId: 'u1',
            delegatorId: 'd1',
            activeServer: { kind: 'cloud', cloudId: 'cloud-9', siteId: 's1' },
        });
        expect(h.stop).toHaveBeenCalledTimes(1);
    });

    it('does not open the profile while the background service is still closing', async () => {
        const h = harness();
        const home = mkdtempSync(join(tmpdir(), 'dou-cli-pause-'));
        const profile = join(home, 'profile');
        mkdirSync(launchAgentsDir(home), { recursive: true });
        writeFileSync(
            plistPath(home, 'prod'),
            renderPlist({ label: 'x', program: ['/x/dou'], profile, stage: 'prod', logFile: '/l' })
        );
        const verbs: string[] = [];
        const exec = async (_file: string, [verb = '']: string[]) => {
            verbs.push(verb);
            return { code: 0, stdout: '', stderr: '' };
        };
        const service = { ...h.service, platform: 'darwin' as NodeJS.Platform, home, exec, unloadWaitMs: 0 };
        try {
            await expect(runCli(['--profile', profile, 'logout'], { ...h, service })).resolves.toBe(1);
            expect(h.err.at(-1)).toBe(
                'The running service io.chatic.dou.prod did not stop in time. Run dou start in a moment to bring it back, then run this command again.'
            );
            expect(h.boot).not.toHaveBeenCalled();
            expect(verbs).toEqual(['print', 'bootout', 'print']);
        } finally {
            rmSync(home, { recursive: true, force: true });
        }
    });

    it('a service serve opens the profile only once no other engine answers', async () => {
        const h = harness();
        const profile = mkdtempSync(join(tmpdir(), 'dou-cli-serve-'));
        const listener = await listenMcp(profile, async () => undefined);
        const abort = new AbortController();
        process.env.XPC_SERVICE_NAME = 'io.chatic.dou.prod';
        try {
            const done = runCli(['--profile', profile, 'serve'], { ...h, signal: abort.signal });
            await new Promise(resolve => setTimeout(resolve, 300));
            expect(h.boot).not.toHaveBeenCalled();
            await listener.close();
            await new Promise(resolve => setTimeout(resolve, 1_500));
            expect(h.boot).toHaveBeenCalledTimes(1);
            abort.abort();
            await expect(done).resolves.toBe(0);
        } finally {
            delete process.env.XPC_SERVICE_NAME;
            await listener.close();
            rmSync(profile, { recursive: true, force: true });
        }
    });

    it('mcp pipes to the running server without booting the runtime', async () => {
        const h = harness();
        const profile = mkdtempSync(join(tmpdir(), 'dou-cli-mcp-'));
        const listener = await listenMcp(profile, async () => '{"id":1}');
        const input = new PassThrough();
        const output = new PassThrough();
        const done = runCli(['--profile', profile, 'mcp'], { ...h, stdio: { input, output } });
        input.end('{"id":1}\n');
        try {
            await expect(done).resolves.toBe(0);
            expect(String(output.read())).toBe('{"id":1}\n');
            expect(h.boot).not.toHaveBeenCalled();
        } finally {
            await listener.close();
            rmSync(profile, { recursive: true, force: true });
        }
    });

    it('clouds prints the entered clouds with their names', async () => {
        const h = harness();
        await expect(runCli(['clouds'], h)).resolves.toBe(0);
        expect(JSON.parse(h.out[0])).toEqual({
            active: 'cloud-9',
            clouds: [
                { cloudId: 'cloud-9', name: 'Nine', kind: 'cloud' },
                { cloudId: 'cloud-2', name: null, kind: 'cloud' },
            ],
        });
    });

    it('sites prints the places of the active cloud and stops the runtime after', async () => {
        const h = harness();
        const list = { cloudId: 'cloud-9', active: null, sites: [{ siteId: 's1', name: 'Dev' }] };
        listSites.mockResolvedValueOnce(list);
        await expect(runCli(['sites'], h)).resolves.toBe(0);
        expect(JSON.parse(h.out[0])).toEqual(list);
        expect(h.stop).toHaveBeenCalledTimes(1);

        const failing = harness();
        listSites.mockRejectedValueOnce(new Error('cloud c did not connect within 30 s'));
        await expect(runCli(['sites'], failing)).rejects.toThrow('did not connect');
        expect(failing.out).toEqual([]);
        expect(failing.stop).toHaveBeenCalledTimes(1);
    });

    it('serve --site enters the place before onReady', async () => {
        const order: string[] = [];
        enterSite.mockImplementationOnce(async () => void order.push('site'));
        const h = harness();
        const controller = new AbortController();
        const done = runCli(['serve', '--site', 's7'], {
            ...h,
            signal: controller.signal,
            hooks: { onReady: async () => void order.push('ready') },
        });
        await new Promise(resolve => setImmediate(resolve));
        controller.abort();
        await expect(done).resolves.toBe(0);
        expect(enterSite).toHaveBeenCalledWith('s7', controller.signal);
        expect(order).toEqual(['site', 'ready']);
    });

    it('serve --site exits 1 without serving when the switch fails', async () => {
        enterSite.mockRejectedValueOnce(new Error('403 NOT ALLOWED'));
        const h = harness();
        const onReady = jest.fn();
        await expect(runCli(['--site', 's7', 'serve'], { ...h, hooks: { onReady } })).resolves.toBe(1);
        expect(h.err).toEqual(['place switch to s7 failed: 403 NOT ALLOWED']);
        expect(onReady).not.toHaveBeenCalled();
        expect(h.out).toEqual([]);
        expect(h.stop).toHaveBeenCalledTimes(1);
    });

    it('serve without --site leaves the place alone, and --site on another command exits 2', async () => {
        const served = harness();
        const stopServing = new AbortController();
        stopServing.abort();
        await runCli(['serve'], { ...served, signal: stopServing.signal });
        expect(enterSite).not.toHaveBeenCalled();
        const h = harness();
        await expect(runCli(['whoami', '--site', 's7'], h)).resolves.toBe(2);
        expect(h.boot).not.toHaveBeenCalled();
        expect(h.err[0]).toContain('--site applies to serve only');
        const empty = harness();
        await expect(runCli(['serve', '--site', ''], empty)).resolves.toBe(2);
        expect(empty.boot).not.toHaveBeenCalled();
        expect(empty.err[0]).toContain('--site needs a place id');
    });

    it('serve --site stops without serving when the stop signal ends the switch', async () => {
        const controller = new AbortController();
        enterSite.mockImplementationOnce(async () => {
            controller.abort();
            throw new Error('aborted');
        });
        const h = harness();
        const onReady = jest.fn();
        await expect(
            runCli(['serve', '--site', 's7'], { ...h, signal: controller.signal, hooks: { onReady } })
        ).resolves.toBe(0);
        expect(onReady).not.toHaveBeenCalled();
        expect(h.err).toEqual([]);
        expect(h.stop).toHaveBeenCalledTimes(1);
    });

    it('asks for sockets only when it serves or lists places', async () => {
        listSites.mockResolvedValue({ cloudId: 'c', active: null, sites: [] });
        for (const command of ['serve', 'sites']) {
            const served = harness();
            const stopServing = new AbortController();
            stopServing.abort();
            await runCli([command], { ...served, signal: stopServing.signal });
            expect(served.boot).toHaveBeenCalledWith(expect.objectContaining({ sockets: true }));
        }
        for (const command of ['whoami', 'clouds']) {
            const h = harness();
            await runCli([command], h);
            expect(h.boot).toHaveBeenCalledWith(expect.objectContaining({ sockets: false }));
        }
    });

    it('boots the prod stage in ~/.dou/prod by default and the dev stage in ~/.dou/dev with --dev', async () => {
        const h = harness();
        await runCli(['whoami'], { ...h, presets: {} });
        expect(h.boot).toHaveBeenLastCalledWith(
            expect.objectContaining({ stage: 'prod', profile: expect.stringMatching(/\.dou[\\/]prod$/) })
        );
        await runCli(['--dev', 'whoami'], { ...h, presets: {} });
        expect(h.boot).toHaveBeenLastCalledWith(
            expect.objectContaining({ stage: 'dev', profile: expect.stringMatching(/\.dou[\\/]dev$/) })
        );
    });

    it('boots with the preset of the stage', async () => {
        const h = harness();
        const presets = {
            prod: { VITE_HOST: 'https://prod.example.com' },
            dev: { VITE_HOST: 'https://dev.example.com' },
        };
        await runCli(['--dev', 'whoami'], { ...h, presets });
        expect(h.boot).toHaveBeenCalledWith(
            expect.objectContaining({ env: expect.objectContaining({ VITE_HOST: 'https://dev.example.com' }) })
        );
    });

    it('refuses --dev in a build that baked only the prod preset', async () => {
        const h = harness();
        await expect(runCli(['--dev', 'whoami'], { ...h, presets: { prod: { VITE_ENV: 'prod' } } })).resolves.toBe(2);
        expect(h.err[0]).toBe('This build has no dev preset. Use --env-file.');
        expect(h.boot).not.toHaveBeenCalled();
    });

    it('boots with the profile given', async () => {
        const h = harness();
        await runCli(['--profile', '/tmp/dou-x', 'whoami'], h);
        expect(h.boot).toHaveBeenCalledWith(expect.objectContaining({ profile: '/tmp/dou-x' }));
    });

    describe('login', () => {
        const waitingThen = (ended: unknown) => (options: { onChange?: (state: unknown) => void }) => {
            options.onChange?.({
                phase: 'waiting',
                code: '80703969',
                expiredAt: Date.now() + 600_000,
                pairingId: 'p1',
            });
            return Promise.resolve(ended);
        };

        it('pairs without a terminal and prints the code and the result as JSON lines', async () => {
            const h = harness();
            pairNode.mockImplementationOnce(waitingThen({ phase: 'done', target: { type: 'relay' } }));
            await expect(runCli(['login', '--json'], { ...h, presets: {} })).resolves.toBe(0);
            expect(h.out.map(line => JSON.parse(line))).toEqual([
                { event: 'code', code: '80703969', expiresAt: expect.any(String) },
                { event: 'done', target: { type: 'relay' } },
            ]);
        });

        it('reports an ended pairing as JSON and exits 1', async () => {
            const h = harness();
            pairNode.mockImplementationOnce(waitingThen({ phase: 'denied' }));
            await expect(runCli(['login', '--json'], { ...h, presets: {} })).resolves.toBe(1);
            expect(JSON.parse(h.out[1])).toEqual({ event: 'ended', phase: 'denied' });
        });

        it('refuses an unknown method', async () => {
            const h = harness();
            await expect(runCli(['login', '--method', 'sms'], { ...h, presets: {} })).resolves.toBe(2);
            expect(h.err[0]).toBe('unknown sign-in method sms; use pair or phone');
            expect(pairNode).not.toHaveBeenCalled();
        });

        it('asks for a method in a terminal, draws the QR and closes the prompt', async () => {
            const h = harness();
            const answers = ['4', '1'];
            const close = jest.fn();
            const prompter = { ask: jest.fn(async () => answers.shift() ?? ''), close };
            pairNode.mockImplementationOnce(waitingThen({ phase: 'done', target: { type: 'relay' } }));
            await expect(runCli(['login'], { ...h, presets: {}, prompter: () => prompter })).resolves.toBe(0);
            expect(h.err[0]).toBe('Sign in to DoU (prod)');
            expect(h.err).toContain('Type a number from 1 to 2.');
            expect(h.err.some(line => line.includes('█'))).toBe(true);
            expect(h.err).toContain('Code 8070 3969 — approve it in DoU on a device that is signed in.');
            expect(h.err.at(-1)).toBe('Signed in (relay).');
            expect(close).toHaveBeenCalled();
        });

        it('hands the phone choice in the menu to the phone sign-in with the prompt', async () => {
            const h = harness();
            const prompter = { ask: jest.fn(async () => '2'), close: jest.fn() };
            phoneLogin.mockResolvedValueOnce(0);
            await expect(runCli(['login'], { ...h, presets: {}, prompter: () => prompter })).resolves.toBe(0);
            expect(phoneLogin).toHaveBeenCalledWith(expect.objectContaining({ json: false, prompter }));
            expect(pairNode).not.toHaveBeenCalled();
        });

        it('opens a prompt for --method phone in a terminal when no number is given', async () => {
            const h = harness();
            const prompter = { ask: jest.fn(), close: jest.fn() };
            phoneLogin.mockResolvedValueOnce(0);
            await runCli(['login', '--method', 'phone'], { ...h, presets: {}, prompter: () => prompter });
            expect(phoneLogin).toHaveBeenCalledWith(expect.objectContaining({ prompter }));
            expect(prompter.ask).not.toHaveBeenCalled();
        });

        it('takes --phone and --code as the phone method without a prompt', async () => {
            const h = harness();
            const prompter = { ask: jest.fn(), close: jest.fn() };
            phoneLogin.mockResolvedValueOnce(1);
            await expect(
                runCli(['login', '--phone', '+821012345678', '--code', '123456', '--country', 'kr', '--json'], {
                    ...h,
                    presets: {},
                    prompter: () => prompter,
                })
            ).resolves.toBe(1);
            expect(phoneLogin).toHaveBeenCalledWith(
                expect.objectContaining({ json: true, phone: '+821012345678', code: '123456', country: 'kr' })
            );
            expect(phoneLogin.mock.calls[0][0].prompter).toBeUndefined();
        });

        it.each([
            [['login', '--code', '123456']],
            [['login', '--method', 'pair', '--phone', '+821012345678']],
            [['whoami', '--phone', '+821012345678']],
            [['whoami', '--slack']],
            [['login', '--method', 'pair', '--skip-code']],
            [['login', '--phone', '+821012345678', '--code', '123456', '--skip-code']],
        ])('refuses phone options that do not fit (%j)', async argv => {
            const h = harness();
            await expect(runCli(argv, { ...h, presets: {} })).resolves.toBe(2);
            expect(phoneLogin).not.toHaveBeenCalled();
            expect(h.boot).not.toHaveBeenCalled();
        });

        it('refuses the dev switches outside the dev stage before booting', async () => {
            const h = harness();
            await expect(
                runCli(['login', '--phone', '+821012345678', '--skip-code', '--json'], { ...h, presets: {} })
            ).resolves.toBe(2);
            expect(phoneLogin).not.toHaveBeenCalled();
            expect(h.boot).not.toHaveBeenCalled();
        });
    });

    describe('status, cloud, place and logout', () => {
        it('status --json reports the stage, the place and the agent settings', async () => {
            const h = harness();
            await expect(
                runCli(['--dev', '--profile', '/tmp/dou-none', 'status', '--json'], { ...h, presets: {} })
            ).resolves.toBe(0);
            expect(JSON.parse(h.out[0])).toMatchObject({
                stage: 'dev',
                signedIn: true,
                place: { cloudId: 'cloud-9', siteId: 's1' },
                agent: { tier: 'write', readRooms: 'all', writeRooms: 'all' },
            });
        });

        it('cloud refuses a cloud the session cannot enter', async () => {
            const h = harness();
            await expect(runCli(['cloud', '--id', 'elsewhere'], { ...h, presets: {} })).resolves.toBe(1);
            expect(h.err[0]).toContain('is not one of your clouds');
        });

        it('place lists the places, or enters one with --id', async () => {
            const h = harness();
            listSites.mockResolvedValueOnce({ cloudId: 'cloud-9', active: 's1', selected: 's1', sites: [] });
            await expect(runCli(['place'], { ...h, presets: {} })).resolves.toBe(0);
            expect(JSON.parse(h.out[0]).cloudId).toBe('cloud-9');
            enterSite.mockResolvedValueOnce(undefined);
            await expect(runCli(['place', '--id', 's2'], { ...h, presets: {} })).resolves.toBe(0);
            expect(enterSite).toHaveBeenCalledWith('s2', expect.anything());
        });

        it('logout needs a terminal', async () => {
            const h = harness();
            await expect(runCli(['logout'], { ...h, presets: {} })).resolves.toBe(1);
            expect(h.err[0]).toBe('dou logout needs a terminal.');
        });
    });

    describe('rooms', () => {
        let profile: string;
        const OFF = `${JSON.stringify({ tier: 'off', allowRooms: [], rateLimit: { perMinute: 10, perHour: 100 } })}\n`;
        const settingsText = () => readFileSync(join(profile, 'settings.json'), 'utf8');
        beforeEach(() => {
            profile = mkdtempSync(join(tmpdir(), 'dou-rooms-'));
            writeFileSync(join(profile, 'settings.json'), OFF);
        });
        afterEach(() => rmSync(profile, { recursive: true, force: true }));

        const run = (args: string[], answers?: string[]) => {
            const h = harness();
            const prompter = answers
                ? { ask: jest.fn(async () => answers.shift() ?? ''), close: jest.fn() }
                : undefined;
            const done = runCli(['--profile', profile, 'rooms', ...args], {
                ...h,
                presets: {},
                prompter: () => prompter,
            });
            return { h, done };
        };

        it('refuses to widen without a terminal and writes nothing', async () => {
            const { h, done } = run(['--tier', 'read', '--allow', 'r1']);
            await expect(done).resolves.toBe(1);
            expect(h.err[0]).toContain('needs a person at a terminal');
            expect(settingsText()).toBe(OFF);
        });

        it('widens in a terminal after a yes, scoping the rooms to the current place', async () => {
            const { h, done } = run(['--tier', 'write', '--allow', 'r1,r2', '--write', 'r1'], ['y']);
            await expect(done).resolves.toBe(0);
            expect(JSON.parse(h.out[0]).saved).toMatchObject({
                tier: 'write',
                allowRooms: ['r1', 'r2'],
                writeRooms: ['r1'],
                scope: { cloudId: 'cloud-9', siteId: 's1' },
            });
        });

        it('keeps the file when the person answers no', async () => {
            const { done } = run(['--tier', 'read', '--allow', 'r1'], ['n']);
            await expect(done).resolves.toBe(1);
            expect(settingsText()).toBe(OFF);
        });

        it('narrows without a terminal', async () => {
            await run(['--tier', 'write', '--allow', 'r1,r2'], ['y']).done;
            const { h, done } = run(['--allow', 'r1']);
            await expect(done).resolves.toBe(0);
            expect(JSON.parse(h.out[0]).saved.allowRooms).toEqual(['r1']);
        });

        it('refuses write rooms that are not allowed', async () => {
            const { h, done } = run(['--tier', 'write', '--allow', 'r1', '--write', 'r2'], ['y']);
            await expect(done).resolves.toBe(2);
            expect(h.err[0]).toBe('write rooms must also be allowed: r2');
        });

        it('starts a profile without settings.json open: every room readable and writable, narrowed without a terminal', async () => {
            rmSync(join(profile, 'settings.json'));
            const shown = run([]);
            await expect(shown.done).resolves.toBe(0);
            expect(JSON.parse(shown.h.out[0]).settings).toMatchObject({
                tier: 'write',
                allowRooms: ['*'],
                writeRooms: ['*'],
            });
            const narrowed = run(['--write', 'r1']);
            await expect(narrowed.done).resolves.toBe(0);
            expect(JSON.parse(narrowed.h.out[0]).saved).toMatchObject({ allowRooms: ['*'], writeRooms: ['r1'] });
        });

        it('widens to every room with * after a yes', async () => {
            const { h, done } = run(['--tier', 'read', '--allow', '*'], ['y']);
            await expect(done).resolves.toBe(0);
            expect(h.err.some(line => line.includes('read all rooms'))).toBe(true);
        });

        it('prints the settings and the place when given nothing to change', async () => {
            const { h, done } = run([]);
            await expect(done).resolves.toBe(0);
            expect(JSON.parse(h.out[0])).toEqual({
                settings: { tier: 'off', allowRooms: [], rateLimit: { perMinute: 10, perHour: 100 } },
                place: { cloudId: 'cloud-9', siteId: 's1' },
            });
        });
    });

    it('login and pair stop with the reason when the build has no server address', async () => {
        delete process.env.VITE_DOU_ENDPOINT;
        const profile = mkdtempSync(join(tmpdir(), 'dou-empty-'));
        try {
            for (const command of ['pair', 'login']) {
                const h = harness();
                await expect(runCli(['--profile', profile, command], { ...h, presets: {} })).resolves.toBe(2);
                expect(h.err[0]).toContain('no server address for the prod stage');
                expect(h.boot).not.toHaveBeenCalled();
            }
        } finally {
            rmSync(profile, { recursive: true, force: true });
        }
    });

    it('pair exits 0 when the pairing is done and 1 otherwise', async () => {
        const h = harness();
        pairNode.mockResolvedValueOnce({ phase: 'done', target: { type: 'relay' } });
        await expect(runCli(['pair'], h)).resolves.toBe(0);
        pairNode.mockResolvedValueOnce({ phase: 'denied' });
        await expect(runCli(['pair'], h)).resolves.toBe(1);
        expect(h.err).toEqual(['pairing denied']);
    });

    it('pair exits 130 when the stop signal ends the wait', async () => {
        const h = harness();
        const controller = new AbortController();
        pairNode.mockImplementationOnce(() => {
            controller.abort();
            return Promise.reject(new Error('pairing aborted'));
        });
        await expect(runCli(['pair'], { ...h, signal: controller.signal })).resolves.toBe(130);
        expect(h.err).toEqual(['pairing aborted']);
    });

    it('--env-file hands the file values to the boot over the process environment', async () => {
        const h = harness();
        const directory = mkdtempSync(join(tmpdir(), 'dou-env-'));
        const path = join(directory, '.env');
        writeFileSync(path, 'VITE_ENV=staging\nVITE_OAUTH_ENDPOINT=https://oauth.example.com\n');
        try {
            await runCli(['--env-file', path, 'whoami'], h);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
        expect(h.boot).toHaveBeenCalledWith(
            expect.objectContaining({
                env: expect.objectContaining({ VITE_ENV: 'staging', VITE_OAUTH_ENDPOINT: 'https://oauth.example.com' }),
            })
        );
    });

    it('reads the profile folder dou.env when no --env-file is given, and --env-file over it', async () => {
        const directory = mkdtempSync(join(tmpdir(), 'dou-env-'));
        writeFileSync(join(directory, 'dou.env'), 'VITE_ENV=from-profile\n');
        const other = join(directory, 'other.env');
        writeFileSync(other, 'VITE_ENV=from-flag\n');
        const own = harness();
        const flagged = harness();
        try {
            await runCli(['--profile', directory, 'whoami'], own);
            await runCli(['--profile', directory, '--env-file', other, 'whoami'], flagged);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
        expect(own.boot).toHaveBeenCalledWith(
            expect.objectContaining({ env: expect.objectContaining({ VITE_ENV: 'from-profile' }) })
        );
        expect(flagged.boot).toHaveBeenCalledWith(
            expect.objectContaining({ env: expect.objectContaining({ VITE_ENV: 'from-flag' }) })
        );
    });

    it('serve hands onReady the profile and the same env map the boot got', async () => {
        const h = harness();
        const directory = mkdtempSync(join(tmpdir(), 'dou-env-'));
        const path = join(directory, '.env');
        writeFileSync(path, 'VITE_FCM_PACKAGE=io.example\n');
        const controller = new AbortController();
        const onReady = jest.fn();
        try {
            const done = runCli(['--env-file', path, '--profile', directory, 'serve'], {
                ...h,
                signal: controller.signal,
                hooks: { onReady },
            });
            await new Promise(resolve => setImmediate(resolve));
            controller.abort();
            await done;
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
        expect(onReady).toHaveBeenCalledWith(
            expect.anything(),
            expect.any(String),
            expect.objectContaining({ VITE_FCM_PACKAGE: 'io.example' })
        );
    });

    it('accepts --parent-pipe in front of a command', async () => {
        const h = harness();
        await expect(runCli(['--parent-pipe', 'whoami'], h)).resolves.toBe(0);
    });

    it('an unknown command prints usage and exits 2', async () => {
        const h = harness();
        await expect(runCli(['nope'], h)).resolves.toBe(2);
        expect(h.boot).not.toHaveBeenCalled();
        expect(h.err[0]).toContain('usage: dou ');
    });

    it('serve calls onReady once after boot and exits 0 on the stop signal', async () => {
        const h = harness();
        const controller = new AbortController();
        const onReady = jest.fn();
        const done = runCli(['serve'], { ...h, signal: controller.signal, hooks: { onReady } });
        await new Promise(resolve => setImmediate(resolve));
        expect(onReady).toHaveBeenCalledTimes(1);
        expect(h.stop).not.toHaveBeenCalled();
        controller.abort();
        await expect(done).resolves.toBe(0);
        expect(h.stop).toHaveBeenCalledTimes(1);
    });

    it('serve stops what onReady returned before it stops the runtime, and stops the runtime when onReady fails', async () => {
        const order: string[] = [];
        const h = harness();
        h.stop.mockImplementation(async () => void order.push('runtime'));
        const controller = new AbortController();
        const done = runCli(['serve'], {
            ...h,
            signal: controller.signal,
            hooks: { onReady: async () => async () => void order.push('hook') },
        });
        await new Promise(resolve => setImmediate(resolve));
        controller.abort();
        await expect(done).resolves.toBe(0);
        expect(order).toEqual(['hook', 'runtime']);

        const failing = harness();
        await expect(
            runCli(['serve'], {
                ...failing,
                hooks: {
                    onReady: async () => {
                        throw new Error('already serving');
                    },
                },
            })
        ).rejects.toThrow('already serving');
        expect(failing.stop).toHaveBeenCalledTimes(1);
    });
});

describe('bootNode', () => {
    let directory: string;
    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), 'dou-'));
    });
    afterEach(() => {
        resetRuntimeEngine();
        rmSync(directory, { recursive: true, force: true });
    });

    it('keeps the Node session files inside <profile>/node and starts signed out', async () => {
        const booted = await bootNode({ profile: directory, writeLine: () => undefined, env: {} });
        const out: string[] = [];
        await runCli(['whoami'], {
            boot: async () => booted,
            io: { out: (l: string) => out.push(l), err: () => undefined },
        });
        expect(JSON.parse(out[0]).signedIn).toBe(false);
        expect(readdirSync(directory)).toEqual(['node']);
    });
});
