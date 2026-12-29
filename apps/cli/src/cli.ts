import type { Readable, Writable } from 'node:stream';
import { parseArgs } from 'node:util';

import { readEnvFile } from './boot';
import type { Boot, Booted } from './boot';
import { awsCredentialCommand } from './commands/awsCredential';
import { cloudsCommand } from './commands/clouds';
import { connectCommand } from './commands/connect';
import { eventsCommand, roomStartOf } from './commands/events';
import { loginCommand } from './commands/login';
import { mcpPipe } from './commands/mcp';
import { miniAppCommand } from './commands/miniApp';
import { pairCommand } from './commands/pair';
import { roomsCommand } from './commands/rooms';
import type { RoomsOptions } from './commands/rooms';
import { serveCommand } from './commands/serve';
import { setupCommand } from './commands/setup';
import { startCommand } from './commands/start';
import { stopCommand } from './commands/stop';
import { uninstallCommand } from './commands/uninstall';
import { defaultServiceHost } from './service/host';
import type { ServiceHost } from './service/host';
import { waitUntilUnserved } from './engine/control';
import { startedByLaunchd } from './service/launchd';
import { pauseService, resumeService, serviceLoaded, serviceServes } from './service/agent';
import type { ConnectEnv } from './connect/claude';
import { cloudCommand, logoutCommand, placeCommand, statusCommand } from './commands/session';
import type { ServeHooks } from './commands/serve';
import { sitesCommand } from './commands/sites';
import { whoamiCommand } from './commands/whoami';
import { PHONE_LOGIN_MESSAGES } from './login/phone';
import { EVENT_STREAMS } from './mcp/eventStreams';
import { profileEnvFile, resolveProfile } from './profile';
import { builtPresets, missingServer, stageEnv } from './stage/presets';
import type { Prompter } from './tty/prompt';
import type { Presets, Stage } from './stage/presets';

export interface CliIo {
    out(line: string): void;
    err(line: string): void;
}

export interface CommandContext {
    io: CliIo;
    signal: AbortSignal;
    booted: Booted;
    hooks: ServeHooks;
    profile: string;
    stage: Stage;
    env: Record<string, string | undefined>;
    site?: string;
    login?: LoginOptions;
    rooms?: RoomsOptions;
    prompter?: Prompter;
    status?: StatusOptions;
    switchTo?: string;
    connect?: ConnectOptions;
    connectEnv?: ConnectEnv;
}

export interface StatusOptions {
    json: boolean;
    service(): Promise<boolean | null>;
}

export interface ConnectOptions {
    target?: string;
}

export interface LoginOptions {
    stage: Stage;
    method?: string;
    json: boolean;
    phone?: string;
    code?: string;
    country?: string;
    dryRun?: boolean;
    slack?: boolean;
    skipCode?: boolean;
    prompter?: Prompter;
}

const COMMANDS = {
    login: loginCommand,
    pair: pairCommand,
    rooms: roomsCommand,
    status: statusCommand,
    cloud: cloudCommand,
    place: placeCommand,
    logout: logoutCommand,
    connect: connectCommand,
    start: startCommand,
    stop: stopCommand,
    uninstall: uninstallCommand,
    whoami: whoamiCommand,
    clouds: cloudsCommand,
    sites: sitesCommand,
    serve: serveCommand,
} as const;

type CommandName = keyof typeof COMMANDS;

const USAGE =
    'usage: dou [--dev] [--profile <dir>] [--env-file <file>] [--parent-pipe] [--log-file <file>] <setup [--json]|login [--method pair|phone] [--phone n [--code c]] [--country cc] [--dry-run] [--slack] [--skip-code] [--json]|status [--json]|cloud [--id id]|place [--id id]|connect claude|mcp|events [--rooms] [--socket] [--state] [--own] [--follow room[=n]]... [--json]|logout|rooms [--tier t] [--allow ids] [--write ids] [--push ids]|pair|whoami|clouds|sites|stop|start|serve [--site <id>]|mini-app pack <site folder>|mini-app deploy <site folder> --project <name> --aws-profile <profile>|aws-credential --cloud <id> --grant <id>>';

const SOCKET_COMMANDS: ReadonlySet<CommandName> = new Set(['serve', 'sites', 'cloud', 'place']);

const SESSION_WRITERS: ReadonlySet<string> = new Set(['cloud', 'place', 'login', 'pair', 'logout']);

const loaded = (host: ServiceHost, stage: Stage): Promise<boolean | null> => serviceLoaded(host, stage);

const serviceState = (stage: Stage, host: ServiceHost) => (): Promise<boolean | null> => loaded(host, stage);

const withPrompter = (prompter: Prompter | undefined): { prompter?: Prompter } => (prompter ? { prompter } : {});

const isCommand = (name: string | undefined): name is CommandName => name !== undefined && name in COMMANDS;

export interface RunCliOptions {
    boot: Boot;
    io: CliIo;
    signal?: AbortSignal;
    hooks?: ServeHooks;
    presets?: Presets;
    prompter?: () => Prompter | undefined;
    service?: ServiceHost;
    connectEnv?: ConnectEnv;
    stdio?: { input: Readable; output: Writable };
}

export const runCli = async (
    argv: string[],
    {
        boot,
        io,
        signal,
        hooks = {},
        presets = builtPresets(),
        prompter,
        service = defaultServiceHost(),
        connectEnv,
        stdio = { input: process.stdin, output: process.stdout },
    }: RunCliOptions
): Promise<number> => {
    if (argv[0] === 'mini-app') return miniAppCommand(argv.slice(1), { io, deps: { env: process.env } });
    let parsed: ReturnType<typeof parse>;
    try {
        parsed = parse(argv);
    } catch (error) {
        io.err(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`);
        return 2;
    }
    const [name] = parsed.positionals;
    if (name === 'aws-credential' && !parsed.values.help) {
        const allowed = new Set(['cloud', 'grant', 'profile', 'dev']);
        if (
            parsed.positionals.length > 1 ||
            parsed.values.profile === '' ||
            Object.keys(parsed.values).some(key => !allowed.has(key))
        ) {
            io.err(`aws-credential takes only --cloud, --grant, --profile <dir> and --dev\n${USAGE}`);
            return 2;
        }
        const stage: Stage = parsed.values.dev ? 'dev' : 'prod';
        return awsCredentialCommand({
            io,
            profile: resolveProfile(parsed.values.profile, stage),
            cloudId: parsed.values.cloud,
            grantId: parsed.values.grant,
        });
    }
    if (name === 'mcp' && !parsed.values.help) {
        if (
            parsed.values.profile === '' ||
            parsed.values['parent-pipe'] ||
            parsed.values['env-file'] !== undefined ||
            parsed.values['log-file'] !== undefined
        ) {
            io.err(`mcp takes only --profile <dir> and --dev\n${USAGE}`);
            return 2;
        }
        const stage: Stage = parsed.values.dev ? 'dev' : 'prod';
        const profile = resolveProfile(parsed.values.profile, stage);
        return mcpPipe({ io, host: service, ...stdio, profile, stage });
    }
    if (name === 'events' && !parsed.values.help) {
        if (
            parsed.values.profile === '' ||
            parsed.values['env-file'] !== undefined ||
            parsed.values['log-file'] !== undefined ||
            parsed.values['parent-pipe']
        ) {
            io.err(
                `events takes only --profile <dir>, --dev, --rooms, --socket, --state, --own, --follow <room>[=<number>] and --json\n${USAGE}`
            );
            return 2;
        }
        const stage: Stage = parsed.values.dev ? 'dev' : 'prod';
        const flagged = EVENT_STREAMS.filter(stream => parsed.values[stream] === true);
        const asked = (parsed.values.follow ?? []).map(roomStartOf);
        const follow = asked.filter(start => start !== null);
        if (follow.length !== asked.length) {
            io.err(`--follow takes <room> or <room>=<number>, the last message number already handled\n${USAGE}`);
            return 2;
        }
        return eventsCommand({
            io,
            host: service,
            output: stdio.output,
            profile: resolveProfile(parsed.values.profile, stage),
            stage,
            streams: flagged.length > 0 ? flagged : [...EVENT_STREAMS],
            json: parsed.values.json === true,
            ...(parsed.values.own === true ? { own: true } : {}),
            ...(follow.length > 0 ? { follow } : {}),
            ...(signal ? { signal } : {}),
        });
    }
    if (name === 'setup' && !parsed.values.help) {
        const global = [
            ...(parsed.values.dev ? ['--dev'] : []),
            ...(parsed.values.profile !== undefined ? ['--profile', parsed.values.profile] : []),
            ...(parsed.values['env-file'] !== undefined ? ['--env-file', parsed.values['env-file']] : []),
        ];
        const { method, phone, code, country } = parsed.values;
        const loginArgs = [
            ...(method !== undefined ? ['--method', method] : []),
            ...(phone !== undefined ? ['--phone', phone] : []),
            ...(code !== undefined ? ['--code', code] : []),
            ...(country !== undefined ? ['--country', country] : []),
            ...(parsed.values['dry-run'] ? ['--dry-run'] : []),
            ...(parsed.values.slack ? ['--slack'] : []),
            ...(parsed.values['skip-code'] ? ['--skip-code'] : []),
        ];
        const options: RunCliOptions = { boot, io, hooks, presets, service, stdio, ...(signal ? { signal } : {}) };
        if (prompter) options.prompter = prompter;
        if (connectEnv) options.connectEnv = connectEnv;
        return setupCommand({
            io,
            json: parsed.values.json === true,
            platform: service.platform,
            loginArgs,
            ...(prompter ? { prompter } : {}),
            run: (args, stepIo) => runCli([...global, ...args], { ...options, io: stepIo }),
        });
    }
    if (parsed.values.help || !isCommand(name)) {
        io.err(USAGE);
        return parsed.values.help ? 0 : 2;
    }
    const site = parsed.values.site;
    if (site !== undefined && name !== 'serve') {
        io.err(`--site applies to serve only\n${USAGE}`);
        return 2;
    }
    if (site === '') {
        io.err(`--site needs a place id\n${USAGE}`);
        return 2;
    }
    const stage: Stage = parsed.values.dev ? 'dev' : 'prod';
    const profile = resolveProfile(parsed.values.profile, stage);
    const envFile = parsed.values['env-file'] ?? profileEnvFile(profile);
    let env: Record<string, string | undefined>;
    try {
        env = stageEnv({
            stage,
            presets,
            processEnv: process.env,
            ...(envFile ? { fileEnv: readEnvFile(envFile) } : {}),
        });
    } catch (error) {
        io.err(error instanceof Error ? error.message : String(error));
        return 2;
    }
    const unconfigured = ['login', 'pair'].includes(name) ? missingServer(env, stage) : undefined;
    if (unconfigured) {
        io.err(unconfigured);
        return 2;
    }
    const json = parsed.values.json === true;
    const { phone, code, country } = parsed.values;
    const dryRun = parsed.values['dry-run'] === true;
    const slack = parsed.values.slack === true;
    const skipCode = parsed.values['skip-code'] === true;
    const phoneGiven =
        phone !== undefined || code !== undefined || country !== undefined || dryRun || slack || skipCode;
    if (phoneGiven && name !== 'login') {
        io.err(`--phone, --code, --country and the dev switches apply to login only\n${USAGE}`);
        return 2;
    }
    if (phoneGiven && parsed.values.method !== undefined && parsed.values.method !== 'phone') {
        io.err(`--phone, --code, --country and the dev switches go with --method phone\n${USAGE}`);
        return 2;
    }
    if (code !== undefined && phone === undefined) {
        io.err(`--code needs the --phone it was sent to\n${USAGE}`);
        return 2;
    }
    if (code !== undefined && skipCode) {
        io.err(`--skip-code replaces --code\n${USAGE}`);
        return 2;
    }
    if ((dryRun || slack || skipCode) && stage !== 'dev') {
        io.err(PHONE_LOGIN_MESSAGES.devOnly);
        return 2;
    }
    const method = parsed.values.method ?? (phoneGiven ? 'phone' : undefined);
    const asks =
        (name === 'login' && !json && (method === undefined || (method === 'phone' && code === undefined))) ||
        ['rooms', 'logout', 'connect', 'uninstall'].includes(name);
    const prompt = asks ? prompter?.() : undefined;
    const login: LoginOptions | undefined =
        name === 'login'
            ? {
                  stage,
                  json,
                  ...(method !== undefined ? { method } : {}),
                  ...(phone !== undefined ? { phone } : {}),
                  ...(code !== undefined ? { code } : {}),
                  ...(country !== undefined ? { country } : {}),
                  ...(dryRun ? { dryRun } : {}),
                  ...(slack ? { slack } : {}),
                  ...(skipCode ? { skipCode } : {}),
                  ...withPrompter(prompt),
              }
            : undefined;
    const { tier, allow, write, push } = parsed.values;
    const rooms: RoomsOptions | undefined =
        name === 'rooms'
            ? { tier, allow, write, push, perMinute: parsed.values['per-minute'], perHour: parsed.values['per-hour'] }
            : undefined;
    const paused =
        SESSION_WRITERS.has(name) && serviceServes(service, stage, profile) && (await loaded(service, stage)) === true;
    if (paused) {
        io.err('Stopping the background service while this command uses the profile.');
        const held = await pauseService(service, stage, profile);
        if (held !== null) {
            prompt?.close();
            const start = stage === 'dev' ? 'dou --dev start' : 'dou start';
            io.err(`${held} Run ${start} in a moment to bring it back, then run this command again.`);
            return 1;
        }
    }
    if (name === 'serve' && startedByLaunchd(env, stage)) {
        const until = signal ?? new AbortController().signal;
        await waitUntilUnserved(profile, until);
        if (until.aborted) return 0;
    }
    let booted: Booted | undefined;
    try {
        booted = await boot({ profile, stage, writeLine: io.out, sockets: SOCKET_COMMANDS.has(name), env });
        const command = COMMANDS[name] as (context: CommandContext, host?: ServiceHost) => Promise<number>;
        return await command(
            {
                io,
                signal: signal ?? new AbortController().signal,
                booted,
                hooks,
                profile,
                stage,
                env,
                ...(site !== undefined ? { site } : {}),
                ...(login ? { login } : {}),
                ...(rooms ? { rooms } : {}),
                ...withPrompter(prompt),
                ...(connectEnv ? { connectEnv } : {}),
                ...(name === 'status' ? { status: { json, service: serviceState(stage, service) } } : {}),
                ...(parsed.values.id !== undefined ? { switchTo: parsed.values.id } : {}),
                ...(name === 'connect' ? { connect: { target: parsed.positionals[1] } } : {}),
            },
            service
        );
    } finally {
        prompt?.close();
        if (booted && name !== 'serve') await booted.stop();
        if (paused) {
            const restarted = await resumeService(service, stage);
            if (!restarted.ok) io.err(`The background service did not start again: ${restarted.message}`);
        }
    }
};

const parse = (argv: string[]) =>
    parseArgs({
        args: argv,
        allowPositionals: true,
        options: {
            dev: { type: 'boolean' },
            profile: { type: 'string' },
            'env-file': { type: 'string' },
            'parent-pipe': { type: 'boolean' },
            'log-file': { type: 'string' },
            site: { type: 'string' },
            method: { type: 'string' },
            phone: { type: 'string' },
            code: { type: 'string' },
            country: { type: 'string' },
            'dry-run': { type: 'boolean' },
            slack: { type: 'boolean' },
            'skip-code': { type: 'boolean' },
            id: { type: 'string' },
            cloud: { type: 'string' },
            grant: { type: 'string' },
            json: { type: 'boolean' },
            tier: { type: 'string' },
            allow: { type: 'string' },
            write: { type: 'string' },
            push: { type: 'string' },
            'per-minute': { type: 'string' },
            'per-hour': { type: 'string' },
            rooms: { type: 'boolean' },
            socket: { type: 'boolean' },
            state: { type: 'boolean' },
            own: { type: 'boolean' },
            follow: { type: 'string', multiple: true },
            help: { type: 'boolean', short: 'h' },
        },
    });
