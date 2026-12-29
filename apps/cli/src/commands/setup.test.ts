import { setupCommand } from './setup';
import type { RunStep } from './setup';

interface World {
    signedIn: boolean;
    service: boolean;
    claude: string[];
    activeCloud: string | null;
    clouds: Array<{ cloudId: string; name: string | null }>;
    activeSite: string | null;
    sites: Array<{ siteId: string; name: string | null }>;
    loginCode?: number;
    loginSendsOnly?: boolean;
    held?: boolean;
}

const fakeRun = (world: World) => {
    const calls: string[][] = [];
    const run: RunStep = async (argv, io) => {
        calls.push(argv);
        const [name, ...rest] = argv;
        if (name === 'status') {
            io.out(
                JSON.stringify({
                    signedIn: world.signedIn,
                    service: world.service,
                    claude: world.claude,
                    place: { cloudId: world.activeCloud, siteId: world.activeSite },
                    agent: { tier: 'write', readRooms: 'all', writeRooms: 'all' },
                })
            );
            return 0;
        }
        if (name === 'login') {
            if ((world.loginCode ?? 0) !== 0) return world.loginCode ?? 1;
            if (world.loginSendsOnly) {
                io.out(JSON.stringify({ event: 'code_sent' }));
                return 0;
            }
            world.signedIn = true;
            io.out(JSON.stringify({ event: 'done' }));
            return 0;
        }
        if (name === 'cloud') {
            if (rest[0] === '--id') world.activeCloud = rest[1] ?? null;
            else io.out(JSON.stringify({ active: world.activeCloud, clouds: world.clouds }));
            return 0;
        }
        if (name === 'place') {
            if (rest[0] === '--id') world.activeSite = rest[1] ?? null;
            else io.out(JSON.stringify({ cloudId: world.activeCloud, active: world.activeSite, sites: world.sites }));
            return 0;
        }
        if (name === 'start') {
            world.service = true;
            if (world.held) {
                io.err('DoU Studio runs its own engine.');
                io.out(JSON.stringify({ started: false }));
                return 1;
            }
            return 0;
        }
        if (name === 'connect') {
            world.claude = ['claude-code:dou'];
            io.out(JSON.stringify({ connected: 'claude-code' }));
            io.err('Connected as dou.');
            return 0;
        }
        return 2;
    };
    return { run, calls };
};

const fresh = (): World => ({
    signedIn: false,
    service: false,
    claude: [],
    activeCloud: null,
    clouds: [{ cloudId: 'c1', name: 'Lemon' }],
    activeSite: null,
    sites: [{ siteId: 's1', name: 'HQ' }],
});

const harness = () => {
    const out: string[] = [];
    const err: string[] = [];
    return { io: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) }, out, err };
};

describe('dou setup', () => {
    it('takes a fresh install to a connected Claude without asking about the only cloud and place', async () => {
        const world = fresh();
        const { run, calls } = fakeRun(world);
        const h = harness();
        await expect(setupCommand({ run, io: h.io, json: true, platform: 'darwin', loginArgs: [] })).resolves.toBe(0);
        expect(calls.filter(call => call[0] !== 'status')).toEqual([
            ['login', '--json'],
            ['cloud'],
            ['cloud', '--id', 'c1'],
            ['place'],
            ['place', '--id', 's1'],
            ['start'],
            ['connect', 'claude'],
        ]);
        const events = h.out.map(line => JSON.parse(line));
        expect(events.find(event => event.event === 'done')).toBeDefined();
        expect(events.at(-1)).toMatchObject({ event: 'ready', claude: ['claude-code:dou'] });
    });

    it('skips every step that is already done', async () => {
        const world: World = {
            ...fresh(),
            signedIn: true,
            service: true,
            claude: ['claude-code:dou'],
            activeCloud: 'c1',
            activeSite: 's1',
        };
        const { run, calls } = fakeRun(world);
        const h = harness();
        await expect(setupCommand({ run, io: h.io, json: false, platform: 'darwin', loginArgs: [] })).resolves.toBe(0);
        expect(calls.filter(call => call[0] !== 'status')).toEqual([['cloud'], ['place']]);
        expect(h.err.join('\n')).toContain('DoU is ready.');
    });

    it('asks which cloud at a terminal when there are several, and takes the first without one', async () => {
        const several = (): World => ({
            ...fresh(),
            clouds: [
                { cloudId: 'c1', name: 'Lemon' },
                { cloudId: 'c2', name: 'Lime' },
            ],
        });
        const asked = fakeRun(several());
        const prompter = { ask: jest.fn(async () => '2'), close: jest.fn() };
        await setupCommand({
            run: asked.run,
            io: harness().io,
            json: false,
            platform: 'darwin',
            loginArgs: [],
            prompter: () => prompter,
        });
        expect(asked.calls).toContainEqual(['cloud', '--id', 'c2']);
        expect(prompter.close).toHaveBeenCalled();

        const unattended = fakeRun(several());
        const h = harness();
        await setupCommand({ run: unattended.run, io: h.io, json: true, platform: 'darwin', loginArgs: [] });
        expect(unattended.calls).toContainEqual(['cloud', '--id', 'c1']);
        expect(h.out.map(line => JSON.parse(line))).toContainEqual(
            expect.objectContaining({ step: 'cloud', cloudId: 'c1', choices: 2 })
        );
    });

    it('stops when sign-in does not finish and passes the login options through', async () => {
        const world = { ...fresh(), loginCode: 1 };
        const { run, calls } = fakeRun(world);
        const h = harness();
        await expect(
            setupCommand({ run, io: h.io, json: true, platform: 'darwin', loginArgs: ['--method', 'phone'] })
        ).resolves.toBe(1);
        expect(calls).toContainEqual(['login', '--json', '--method', 'phone']);
        expect(calls.some(call => call[0] === 'start')).toBe(false);
    });

    it('waits after a phone code was only sent, and goes no further', async () => {
        const { run, calls } = fakeRun({ ...fresh(), loginSendsOnly: true });
        const h = harness();
        await expect(
            setupCommand({ run, io: h.io, json: true, platform: 'darwin', loginArgs: ['--phone', '+821000000000'] })
        ).resolves.toBe(0);
        expect(calls.filter(call => call[0] !== 'status').map(call => call[0])).toEqual(['login']);
        expect(h.out.map(line => JSON.parse(line)).at(-1)).toEqual({ event: 'waiting', step: 'login' });
    });

    it('does not try the background service off macOS and Windows', async () => {
        const { run, calls } = fakeRun(fresh());
        const h = harness();
        await expect(setupCommand({ run, io: h.io, json: true, platform: 'linux', loginArgs: [] })).resolves.toBe(0);
        expect(calls.some(call => call[0] === 'start')).toBe(false);
        expect(h.out.map(line => JSON.parse(line))).toContainEqual(
            expect.objectContaining({ step: 'service', skipped: 'not macOS or Windows' })
        );
    });

    it('goes on to Claude when another engine holds the profile', async () => {
        const { run } = fakeRun({ ...fresh(), held: true });
        const err: string[] = [];
        const io = { out: () => undefined, err: (line: string) => void err.push(line) };
        await expect(setupCommand({ io, json: false, platform: 'darwin', loginArgs: [], run })).resolves.toBe(0);
        expect(err.join('\n')).toContain('! DoU Studio runs its own engine.');
        expect(err.join('\n')).toContain('Connected as dou.');
    });

    it('starts the background service on Windows', async () => {
        const { run, calls } = fakeRun(fresh());
        const h = harness();
        await expect(setupCommand({ run, io: h.io, json: true, platform: 'win32', loginArgs: [] })).resolves.toBe(0);
        expect(calls.some(call => call[0] === 'start')).toBe(true);
        expect(h.out.map(line => JSON.parse(line))).not.toContainEqual(
            expect.objectContaining({ skipped: expect.anything() })
        );
    });
});
