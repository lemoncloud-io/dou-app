import type { CliIo } from '../cli';
import { runsInBackground } from '../service/host';
import { chooseNumber } from '../tty/prompt';
import type { Prompter } from '../tty/prompt';

export type RunStep = (argv: string[], io: CliIo) => Promise<number>;

export interface SetupOptions {
    run: RunStep;
    io: CliIo;
    json: boolean;
    platform: NodeJS.Platform;
    loginArgs: string[];
    prompter?: () => Prompter | undefined;
}

interface Status {
    signedIn?: boolean;
    service?: boolean | null;
    claude?: string[];
    place?: { cloudId: string | null; siteId: string | null };
    agent?: { tier: string; readRooms: number | 'all'; writeRooms: number | 'all' };
}

interface Named {
    id: string;
    name: string | null;
}

const captured = (): { io: CliIo; out: string[]; err: string[] } => {
    const out: string[] = [];
    const err: string[] = [];
    return { io: { out: line => out.push(line), err: line => err.push(line) }, out, err };
};

const parsed = <T>(line: string): T | null => {
    try {
        return JSON.parse(line) as T;
    } catch {
        return null;
    }
};

const lastJson = <T>(lines: string[]): T | null =>
    lines.reduceRight<T | null>((found, line) => found ?? parsed<T>(line), null);

export const setupCommand = async (options: SetupOptions): Promise<number> => {
    const { run, io, json, platform } = options;
    const say = (event: Record<string, unknown>, human: string): void => {
        if (json) io.out(JSON.stringify(event));
        else io.err(human);
    };
    const quiet = async <T>(argv: string[]): Promise<{ code: number; value: T | null; err: string[] }> => {
        const sink = captured();
        const code = await run(argv, sink.io);
        return { code, value: lastJson<T>(sink.out), err: sink.err };
    };
    const choose = async (title: string, rows: Named[]): Promise<Named> => {
        const first = rows[0] as Named;
        if (rows.length === 1 || json) return first;
        const prompter = options.prompter?.();
        if (!prompter) return first;
        try {
            return await chooseNumber(
                prompter,
                io.err,
                title,
                rows.map(row => ({ value: row, label: row.name ? `${row.name} (${row.id})` : row.id, available: true }))
            );
        } finally {
            prompter.close();
        }
    };

    const status = async (): Promise<Status> => (await quiet<Status>(['status', '--json'])).value ?? {};

    let now = await status();
    if (now.signedIn) say({ event: 'step', step: 'login', done: true }, '✓ Signed in.');
    else {
        say({ event: 'step', step: 'login' }, 'Signing in to DoU…');
        const code = await run(['login', ...(json ? ['--json'] : []), ...options.loginArgs], io);
        if (code !== 0) {
            say({ event: 'stopped', step: 'login', code }, 'Sign-in did not finish. Run dou setup again to retry.');
            return code;
        }
        if (!(await status()).signedIn) {
            say(
                { event: 'waiting', step: 'login' },
                'Not signed in yet. Run dou setup again with the code (--code <code>) to continue.'
            );
            return 0;
        }
    }

    const clouds = await quiet<{ active: string | null; clouds: Array<{ cloudId: string; name: string | null }> }>([
        'cloud',
    ]);
    const cloudRows = (clouds.value?.clouds ?? []).map(row => ({ id: row.cloudId, name: row.name }));
    let cloudId = clouds.value?.active ?? null;
    if (!cloudId && cloudRows.length > 0) {
        const picked = await choose('Which cloud should Claude use?', cloudRows);
        const switched = await quiet(['cloud', '--id', picked.id]);
        if (switched.code !== 0) {
            say(
                { event: 'stopped', step: 'cloud', cloudId: picked.id, reason: switched.err.join(' ') },
                `Could not enter cloud ${picked.name ?? picked.id}: ${switched.err.join(' ')}`
            );
            return switched.code;
        }
        cloudId = picked.id;
        say(
            { event: 'step', step: 'cloud', cloudId, name: picked.name, choices: cloudRows.length },
            `✓ Cloud: ${picked.name ?? picked.id}${cloudRows.length > 1 ? ' (change with dou cloud --id <id>)' : ''}`
        );
    } else if (cloudId) {
        const row = cloudRows.find(item => item.id === cloudId);
        say({ event: 'step', step: 'cloud', cloudId, done: true }, `✓ Cloud: ${row?.name ?? cloudId}`);
    }

    if (cloudId) {
        const places = await quiet<{ active: string | null; sites: Array<{ siteId: string; name: string | null }> }>([
            'place',
        ]);
        const placeRows = (places.value?.sites ?? []).map(row => ({ id: row.siteId, name: row.name }));
        const active = places.value?.active ?? null;
        if (!active && placeRows.length > 0) {
            const picked = await choose('Which place should Claude use?', placeRows);
            const entered = await quiet(['place', '--id', picked.id]);
            if (entered.code !== 0) {
                say(
                    { event: 'stopped', step: 'place', siteId: picked.id, reason: entered.err.join(' ') },
                    `Could not enter place ${picked.name ?? picked.id}: ${entered.err.join(' ')}`
                );
                return entered.code;
            }
            say(
                { event: 'step', step: 'place', siteId: picked.id, name: picked.name, choices: placeRows.length },
                `✓ Place: ${picked.name ?? picked.id}${placeRows.length > 1 ? ' (change with dou place --id <id>)' : ''}`
            );
        } else if (active) {
            const row = placeRows.find(item => item.id === active);
            say({ event: 'step', step: 'place', siteId: active, done: true }, `✓ Place: ${row?.name ?? active}`);
        }
    }

    now = await status();
    if (!runsInBackground(platform)) {
        say(
            { event: 'step', step: 'service', skipped: 'not macOS or Windows' },
            '! Background service runs on macOS and Windows only. Keep `dou serve` running in a terminal.'
        );
    } else if (now.service) {
        say({ event: 'step', step: 'service', done: true }, '✓ DoU is running in the background.');
    } else {
        const started = await quiet<{ started?: boolean }>(['start']);
        const held = started.value?.started === false;
        if (started.code !== 0 && !held) {
            say(
                { event: 'stopped', step: 'service', reason: started.err.join(' ') },
                `Could not start the background service: ${started.err.join(' ')}`
            );
            return started.code;
        }
        if (held) say({ event: 'step', step: 'service', held: true }, `! ${started.err.join(' ')}`);
        else say({ event: 'step', step: 'service' }, '✓ DoU now runs in the background.');
    }

    if ((now.claude ?? []).length > 0) {
        say({ event: 'step', step: 'claude', done: true, claude: now.claude }, `✓ Claude: ${now.claude?.join(', ')}`);
    } else {
        const connected = await quiet<{ connected?: string; conflict?: unknown }>(['connect', 'claude']);
        if (connected.code !== 0) {
            if (connected.value?.conflict) io.out(JSON.stringify(connected.value));
            say(
                { event: 'stopped', step: 'claude', reason: connected.err.join(' ') },
                connected.err.join('\n') || 'dou connect claude failed.'
            );
            return connected.code;
        }
        say({ event: 'step', step: 'claude', connected: connected.value?.connected }, `✓ ${connected.err.join(' ')}`);
    }

    now = await status();
    say(
        { event: 'ready', place: now.place, agent: now.agent, claude: now.claude },
        [
            '',
            'DoU is ready.',
            `Claude can read ${now.agent?.readRooms ?? 0} rooms and post in ${now.agent?.writeRooms ?? 0}; it asks you in the chat before it first posts, and "don't ask again" keeps that.`,
            'Restart Claude (or run /mcp in Claude Code) so it picks up DoU.',
        ].join('\n')
    );
    return 0;
};
