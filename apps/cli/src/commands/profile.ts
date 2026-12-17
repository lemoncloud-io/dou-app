import { statSync } from 'node:fs';
import { basename, isAbsolute, resolve } from 'node:path';

import { AgentToolError, toolErrorBody } from '@chatic/agent-tools';

import type { CliIo } from '../cli';
import { profileKey } from '../connect/claude';
import { engineAlive } from '../hub/upstream';
import {
    createFolder,
    labelOf,
    readDefault,
    readKind,
    retireFolder,
    rootsFor,
    stageDefault,
    stageFolders,
    writeName,
} from '../profile/folders';
import type { ProfileRoots } from '../profile/folders';
import { removeProfile, studioView } from '../hub/profiles';
import { deleteRefusal } from '../profile/remove';
import { serviceServes } from '../service/agent';
import type { ServiceHost } from '../service/host';
import { PROFILE_USAGE } from './profileArgs';
import type { ProfileArgs } from './profileArgs';

export interface ProfileDeps {
    studioDirs: (candidates: string[]) => Promise<string[]>;
    engineRuns: (dir: string) => Promise<boolean>;
    remove: (dir: string) => Promise<void>;
    serviceServes: (dir: string) => boolean;
}

const hostDeps = (host: ServiceHost, stage: ProfileRoots['stage']): ProfileDeps => ({
    studioDirs: async candidates => (await studioView(candidates)).dirs,
    engineRuns: engineAlive,
    remove: removeProfile,
    serviceServes: dir => serviceServes(host, stage, dir),
});

const isFolder = (path: string): boolean => {
    try {
        return statSync(path).isDirectory();
    } catch {
        return false;
    }
};

const profiles = (roots: ProfileRoots): string[] => {
    const seen = new Set<string>();
    return [stageDefault(roots), ...stageFolders(roots)].filter(dir => {
        const key = profileKey(dir);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
};

const chosenDefault = (roots: ProfileRoots): string => readDefault(stageDefault(roots)) ?? stageDefault(roots);

const find = (roots: ProfileRoots, folder: string): string => {
    const wanted = folder.trim();
    if (isAbsolute(wanted)) {
        const dir = resolve(wanted);
        if (isFolder(dir)) return dir;
        throw new AgentToolError('unknown_profile', `No profile at ${wanted}.`);
    }
    const found = stageFolders(roots).find(dir => basename(dir) === wanted);
    if (found) return found;
    throw new AgentToolError(
        'unknown_profile',
        `No ${roots.stage} profile named ${wanted}. dou profile list shows them.`
    );
};

const entryOf = (dir: string, roots: ProfileRoots) => ({
    profile: basename(dir),
    dir,
    name: labelOf(dir, roots),
    kind: readKind(dir),
    default: profileKey(dir) === profileKey(chosenDefault(roots)),
});

const act = async (args: ProfileArgs, roots: ProfileRoots, deps: ProfileDeps): Promise<Record<string, unknown>> => {
    switch (args.action) {
        case 'list':
            return { profiles: profiles(roots).map(dir => entryOf(dir, roots)) };
        case 'create': {
            const dir = createFolder(roots, args.name, args.kind);
            return entryOf(dir, roots);
        }
        case 'rename': {
            const dir = find(roots, args.folder);
            const name = writeName(dir, args.name);
            return { ...entryOf(dir, roots), custom: name !== null };
        }
        case 'delete': {
            const dir = find(roots, args.folder);
            const refused = await deleteRefusal(roots, dir, {
                defaultDir: chosenDefault(roots),
                studioHosts: async candidate =>
                    (await deps.studioDirs(profiles(roots))).some(open => profileKey(open) === profileKey(candidate)),
                engineRuns: deps.engineRuns,
                serviceServes: deps.serviceServes,
            });
            if (refused) throw refused;
            retireFolder(roots, dir);
            await deps.remove(dir);
            return { deleted: basename(dir), dir };
        }
        default:
            throw new AgentToolError('bad_params', PROFILE_USAGE);
    }
};

const print = (io: CliIo, result: Record<string, unknown>): void => {
    if (Array.isArray(result.profiles)) {
        for (const entry of result.profiles as ReturnType<typeof entryOf>[]) {
            io.out(`${entry.profile}: ${entry.name}${entry.default ? ' (default)' : ''}  ${entry.dir}`);
        }
        return;
    }
    if (typeof result.deleted === 'string') {
        io.out(`Deleted ${result.deleted} (${String(result.dir)}).`);
        return;
    }
    io.out(`${String(result.profile)}: ${String(result.name)}  ${String(result.dir)}`);
};

export const runProfile = async (
    { io, host, ...args }: ProfileArgs & { io: CliIo; host: ServiceHost },
    deps: ProfileDeps = hostDeps(host, args.stage)
): Promise<number> => {
    const roots = rootsFor(host.home, args.stage);
    try {
        const result = await act(args, roots, deps);
        if (args.json) io.out(JSON.stringify(result));
        else print(io, result);
        return 0;
    } catch (error) {
        const body = toolErrorBody(error);
        if (args.json) io.out(JSON.stringify({ error: body }));
        else io.err(body.message);
        return args.action === 'usage' ? 2 : 1;
    }
};
