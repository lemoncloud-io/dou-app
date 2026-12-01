import { parseArgs } from 'node:util';

import { readEnvFile } from './boot';
import type { Boot, Booted } from './boot';
import { cloudsCommand } from './commands/clouds';
import { loginCommand } from './commands/login';
import { pairCommand } from './commands/pair';
import { roomsCommand } from './commands/rooms';
import type { RoomsOptions } from './commands/rooms';
import { serveCommand } from './commands/serve';
import type { ServeHooks } from './commands/serve';
import { sitesCommand } from './commands/sites';
import { whoamiCommand } from './commands/whoami';
import { resolveProfile } from './profile';
import { builtPresets, stageEnv } from './stage/presets';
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
}

export interface LoginOptions {
    stage: Stage;
    method?: string;
    json: boolean;
    prompter?: Prompter;
}

const COMMANDS = {
    login: loginCommand,
    pair: pairCommand,
    rooms: roomsCommand,
    whoami: whoamiCommand,
    clouds: cloudsCommand,
    sites: sitesCommand,
    serve: serveCommand,
} as const;

type CommandName = keyof typeof COMMANDS;

const USAGE =
    'usage: dou [--dev] [--profile <dir>] [--env-file <file>] [--parent-pipe] <login [--method pair] [--json]|rooms [--tier t] [--allow ids] [--write ids]|pair|whoami|clouds|sites|serve [--site <id>]>';

const SOCKET_COMMANDS: ReadonlySet<CommandName> = new Set(['serve', 'sites']);

const withPrompter = (prompter: Prompter | undefined): { prompter?: Prompter } => (prompter ? { prompter } : {});

const isCommand = (name: string | undefined): name is CommandName => name !== undefined && name in COMMANDS;

export interface RunCliOptions {
    boot: Boot;
    io: CliIo;
    signal?: AbortSignal;
    hooks?: ServeHooks;
    presets?: Presets;
    prompter?: () => Prompter | undefined;
}

export const runCli = async (
    argv: string[],
    { boot, io, signal, hooks = {}, presets = builtPresets(), prompter }: RunCliOptions
): Promise<number> => {
    let parsed: ReturnType<typeof parse>;
    try {
        parsed = parse(argv);
    } catch (error) {
        io.err(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`);
        return 2;
    }
    const [name] = parsed.positionals;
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
    const envFile = parsed.values['env-file'];
    const stage: Stage = parsed.values.dev ? 'dev' : 'prod';
    const profile = resolveProfile(parsed.values.profile, stage);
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
    const json = parsed.values.json === true;
    const method = parsed.values.method;
    const asks = (name === 'login' && !json && method === undefined) || name === 'rooms';
    const prompt = asks ? prompter?.() : undefined;
    const login: LoginOptions | undefined =
        name === 'login'
            ? { stage, json, ...(method !== undefined ? { method } : {}), ...withPrompter(prompt) }
            : undefined;
    const { tier, allow, write } = parsed.values;
    const rooms: RoomsOptions | undefined =
        name === 'rooms'
            ? { tier, allow, write, perMinute: parsed.values['per-minute'], perHour: parsed.values['per-hour'] }
            : undefined;
    const booted = await boot({ profile, stage, writeLine: io.out, sockets: SOCKET_COMMANDS.has(name), env });
    try {
        return await COMMANDS[name]({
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
        });
    } finally {
        prompt?.close();
        if (name !== 'serve') await booted.stop();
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
            site: { type: 'string' },
            method: { type: 'string' },
            json: { type: 'boolean' },
            tier: { type: 'string' },
            allow: { type: 'string' },
            write: { type: 'string' },
            'per-minute': { type: 'string' },
            'per-hour': { type: 'string' },
            help: { type: 'boolean', short: 'h' },
        },
    });
