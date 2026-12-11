import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';

import { AgentToolError } from '@chatic/agent-tools';

import { profileKey } from '../connect/claude';
import { STAGE_FILE } from '../profile';
import type { Stage } from '../stage/presets';

export const HUB_FILE = 'hub.json';
const NAME_FILE = 'profile.json';
const NAME_LIMIT = 40;
const NUMBERED = /^(dev|prod)(?:-(\d+))?$/;

export interface HubRoots {
    root: string;
    stage: Stage;
    home: string;
}

export const rootsFor = (home: string, stage: Stage): HubRoots => ({ root: join(home, '.dou'), stage, home });

export const stageDefault = ({ root, stage }: HubRoots): string => join(root, stage);

const isFolder = (path: string): boolean => {
    try {
        return statSync(path).isDirectory();
    } catch {
        return false;
    }
};

const stageOf = (dir: string): string | null => {
    try {
        return readFileSync(join(dir, STAGE_FILE), 'utf8').trim() || null;
    } catch {
        return null;
    }
};

export const numberOf = (dir: string, stage: Stage): number | null => {
    const match = NUMBERED.exec(basename(dir));
    if (!match || match[1] !== stage) return null;
    return match[2] === undefined ? 1 : Number(match[2]);
};

export const stageFolders = (roots: HubRoots): string[] => {
    let names: string[];
    try {
        names = readdirSync(roots.root);
    } catch {
        return [];
    }
    return names
        .map(name => join(roots.root, name))
        .filter(dir => numberOf(dir, roots.stage) !== null && isFolder(dir))
        .filter(dir => {
            const recorded = stageOf(dir);
            return recorded === null || recorded === roots.stage;
        })
        .sort((a, b) => (numberOf(a, roots.stage) ?? 0) - (numberOf(b, roots.stage) ?? 0));
};

export const readName = (dir: string): string | null => {
    try {
        const value: unknown = JSON.parse(readFileSync(join(dir, NAME_FILE), 'utf8'));
        const name = (value as { name?: unknown } | null)?.name;
        return typeof name === 'string' && name.trim() ? name.trim() : null;
    } catch {
        return null;
    }
};

export const writeAtomic = (file: string, text: string): void => {
    const staged = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
    writeFileSync(staged, text, { mode: 0o600 });
    renameSync(staged, file);
};

export const cleanName = (name: string): string => name.replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT);

export const writeName = (dir: string, name: string): string | null => {
    const clean = cleanName(name);
    const file = join(dir, NAME_FILE);
    if (!clean) {
        rmSync(file, { force: true });
        return null;
    }
    writeAtomic(file, `${JSON.stringify({ name: clean })}\n`);
    return clean;
};

export const labelOf = (dir: string, roots: HubRoots): string => {
    const named = readName(dir);
    if (named) return named;
    const number = numberOf(dir, roots.stage);
    if (number === 1 && profileKey(dir) === profileKey(stageDefault(roots))) return 'Default profile';
    return number !== null ? `Profile ${number}` : basename(dir);
};

const hubFile = (home: string): string => join(home, HUB_FILE);

export const readDefault = (home: string): string | null => {
    try {
        const value: unknown = JSON.parse(readFileSync(hubFile(home), 'utf8'));
        const chosen = (value as { default?: unknown } | null)?.default;
        return typeof chosen === 'string' && isAbsolute(chosen) ? chosen : null;
    } catch {
        return null;
    }
};

export const writeDefault = (home: string, dir: string): void => {
    mkdirSync(home, { recursive: true, mode: 0o700 });
    writeAtomic(hubFile(home), `${JSON.stringify({ default: dir })}\n`);
};

export const nextFolder = (roots: HubRoots): string => {
    const taken = new Set(stageFolders(roots).map(dir => numberOf(dir, roots.stage)));
    let number = 2;
    while (taken.has(number) || existsSync(join(roots.root, `${roots.stage}-${number}`))) number += 1;
    return join(roots.root, `${roots.stage}-${number}`);
};

const MAX_CREATE_TRIES = 20;

export const createFolder = (roots: HubRoots, name?: string): string => {
    mkdirSync(roots.root, { recursive: true, mode: 0o700 });
    let dir = nextFolder(roots);
    for (let tries = 0; ; tries += 1) {
        try {
            mkdirSync(dir, { mode: 0o700 });
            break;
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || tries >= MAX_CREATE_TRIES) throw error;
            dir = nextFolder(roots);
        }
    }
    writeFileSync(join(dir, STAGE_FILE), `${roots.stage}\n`, { mode: 0o600 });
    if (name) writeName(dir, name);
    return dir;
};

export const deletable = (roots: HubRoots, dir: string): string | null => {
    const key = profileKey(dir);
    if (key === profileKey(stageDefault(roots))) return 'The stage default profile cannot be deleted.';
    if (profileKey(dirname(dir)) !== profileKey(roots.root) || numberOf(dir, roots.stage) === null) {
        return `Only numbered profiles in ${roots.root} can be deleted here.`;
    }
    return null;
};

export const removeFolder = (dir: string): void => rmSync(dir, { recursive: true, force: true });

export interface ProfileRef {
    dir: string;
    folder: string;
    label: string;
}

export const resolveRef = (ref: string, known: string[], roots: HubRoots): string => {
    const wanted = ref.trim();
    if (!wanted) throw new AgentToolError('bad_profile', 'Name a profile.');
    if (isAbsolute(wanted)) {
        const key = profileKey(resolve(wanted));
        const found = known.find(dir => profileKey(dir) === key);
        if (found) return found;
        throw new AgentToolError('unknown_profile', `No profile at ${wanted}. profiles_list shows the profiles.`);
    }
    const lower = wanted.toLowerCase();
    const matches = known.filter(
        dir => basename(dir).toLowerCase() === lower || labelOf(dir, roots).toLowerCase() === lower
    );
    const unique = [...new Set(matches)];
    if (unique.length === 1) return unique[0] as string;
    if (unique.length > 1) {
        throw new AgentToolError('ambiguous_profile', `${wanted} names more than one profile; use the folder path.`);
    }
    throw new AgentToolError('unknown_profile', `No profile named ${wanted}. profiles_list shows the profiles.`);
};
