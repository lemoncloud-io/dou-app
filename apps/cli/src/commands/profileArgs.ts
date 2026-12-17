import { isProfileKind } from '../profile/folders';
import type { ProfileKind } from '../profile/folders';
import type { Stage } from '../stage/presets';

export const PROFILE_USAGE =
    'usage: dou [--dev] profile <list|create [--name <name>] [--kind <dou-web|mini-app>]|rename <folder> (<name>|--name <name>)|delete <folder>> [--json]';

export type ProfileAction =
    | { action: 'list' }
    | { action: 'create'; name?: string; kind?: ProfileKind }
    | { action: 'rename'; folder: string; name: string }
    | { action: 'delete'; folder: string };

export type ProfileArgs = { stage: Stage; json: boolean } & (ProfileAction | { action: 'usage' });

export const profileArgs = (argv: string[]): ProfileArgs | null => {
    let stage: Stage = 'prod';
    let json = false;
    let name: string | undefined;
    let kind: string | undefined;
    let bad = false;
    let options = true;
    const words: string[] = [];
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index] as string;
        if (words.length === 0 && arg !== '--dev' && arg !== 'profile') return null;
        if (!options) words.push(arg);
        else if (arg === '--') options = false;
        else if (arg === '--dev') stage = 'dev';
        else if (arg === '--json') json = true;
        else if (arg === '--name' && index + 1 < argv.length && name === undefined) {
            index += 1;
            name = argv[index];
        } else if (arg === '--kind' && index + 1 < argv.length && kind === undefined) {
            index += 1;
            kind = argv[index];
        } else if (arg.startsWith('--')) bad = true;
        else words.push(arg);
    }
    if (words[0] !== 'profile') return null;
    const [, action, ...rest] = words;
    const base = { stage, json };
    if (bad || (kind !== undefined && (action !== 'create' || !isProfileKind(kind)))) {
        return { ...base, action: 'usage' };
    }
    if (action === 'list' && rest.length === 0 && name === undefined) return { ...base, action };
    if (action === 'create' && rest.length === 0) {
        return {
            ...base,
            action,
            ...(name !== undefined ? { name } : {}),
            ...(isProfileKind(kind) ? { kind } : {}),
        };
    }
    if (action === 'rename' && rest.length === (name === undefined ? 2 : 1)) {
        return { ...base, action, folder: rest[0] as string, name: name ?? (rest[1] as string) };
    }
    if (action === 'delete' && rest.length === 1 && name === undefined) {
        return { ...base, action, folder: rest[0] as string };
    }
    return { ...base, action: 'usage' };
};
