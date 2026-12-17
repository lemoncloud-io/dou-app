import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join } from 'node:path';

import { profileKey } from '../connect/claude';
import type { Stage } from '../stage/presets';
import { STAGE_FILE } from './index';

export const HUB_FILE = 'hub.json';
export const NAME_FILE = 'profile.json';
export const NAME_LIMIT = 40;
export const PROFILE_KINDS = ['dou-web', 'mini-app'] as const;
export type ProfileKind = (typeof PROFILE_KINDS)[number];
export const DEFAULT_KIND: ProfileKind = 'dou-web';
const MAX_NUMBER = 0xffff_ffff;
const WHITESPACE = /[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/gu;
const CONTROL = /\p{Cc}/gu;

export interface ProfileRoots {
    root: string;
    stage: Stage;
    home: string;
}

export const rootsFor = (home: string, stage: Stage): ProfileRoots => ({ root: join(home, '.dou'), stage, home });

export const stageDefault = ({ root, stage }: ProfileRoots): string => join(root, stage);

export const folderNumber = (name: string, stage: string): number | null => {
    if (name === stage) return 1;
    if (!name.startsWith(`${stage}-`)) return null;
    const digits = name.slice(stage.length + 1);
    if (!/^[1-9]\d*$/.test(digits)) return null;
    const number = Number(digits);
    return number >= 2 && number <= MAX_NUMBER ? number : null;
};

export const numberOf = (dir: string, stage: Stage): number | null => folderNumber(basename(dir), stage);

const isFolder = (path: string): boolean => {
    try {
        return statSync(path).isDirectory();
    } catch {
        return false;
    }
};

export const recordedStage = (dir: string): string | null => {
    try {
        return readFileSync(join(dir, STAGE_FILE), 'utf8').trim() || null;
    } catch {
        return null;
    }
};

export const stageFolders = (roots: ProfileRoots): string[] => {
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
            const recorded = recordedStage(dir);
            return recorded === null || recorded === roots.stage;
        })
        .sort((a, b) => (numberOf(a, roots.stage) ?? 0) - (numberOf(b, roots.stage) ?? 0));
};

const trimSpaces = (text: string): string => text.replace(/^ +| +$/g, '');

export const cleanName = (name: string): string =>
    trimSpaces(
        [...trimSpaces(name.replace(WHITESPACE, ' ').replace(CONTROL, '').replace(/ +/g, ' '))]
            .slice(0, NAME_LIMIT)
            .join('')
    );

const readFields = (dir: string): Record<string, unknown> => {
    try {
        const value: unknown = JSON.parse(readFileSync(join(dir, NAME_FILE), 'utf8'));
        return value !== null && typeof value === 'object' && !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : {};
    } catch {
        return {};
    }
};

export const isProfileKind = (value: unknown): value is ProfileKind =>
    typeof value === 'string' && (PROFILE_KINDS as readonly string[]).includes(value);

export const kindOfFields = (fields: Record<string, unknown>): ProfileKind =>
    isProfileKind(fields.kind) ? fields.kind : DEFAULT_KIND;

export const readName = (dir: string): string | null => {
    const name = readFields(dir).name;
    return typeof name === 'string' ? cleanName(name) || null : null;
};

export const readKind = (dir: string): ProfileKind => kindOfFields(readFields(dir));

export const writeAtomic = (file: string, text: string): void => {
    const staged = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
    writeFileSync(staged, text, { mode: 0o600 });
    renameSync(staged, file);
};

const writeFields = (dir: string, name: string | null, kind: ProfileKind): void => {
    const file = join(dir, NAME_FILE);
    const fields = { ...(name ? { name } : {}), ...(kind !== DEFAULT_KIND ? { kind } : {}) };
    if (Object.keys(fields).length === 0) {
        rmSync(file, { force: true });
        return;
    }
    writeAtomic(file, `${JSON.stringify(fields)}\n`);
};

export const writeName = (dir: string, name: string): string | null => {
    const clean = cleanName(name) || null;
    writeFields(dir, clean, readKind(dir));
    return clean;
};

export const labelOf = (dir: string, roots: ProfileRoots): string => {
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

const lastFile = ({ root, stage }: ProfileRoots): string => join(root, `${stage}.last`);

export const lastNumber = (roots: ProfileRoots): number => {
    try {
        const number = Number(readFileSync(lastFile(roots), 'utf8').trim());
        return Number.isSafeInteger(number) && number > 1 ? number : 1;
    } catch {
        return 1;
    }
};

const MAX_MARK_TRIES = 5;

const raiseLast = (roots: ProfileRoots, number: number): void => {
    for (let tries = 0; tries < MAX_MARK_TRIES && lastNumber(roots) < number; tries += 1) {
        writeAtomic(lastFile(roots), `${number}\n`);
    }
};

export const retireFolder = (roots: ProfileRoots, dir: string): void => {
    const number = numberOf(dir, roots.stage);
    if (number !== null && number > 1) raiseLast(roots, number);
};

export const nextFolder = (roots: ProfileRoots): string => {
    const listed = stageFolders(roots).map(dir => numberOf(dir, roots.stage) ?? 1);
    let number = Math.max(1, lastNumber(roots), ...listed) + 1;
    while (existsSync(join(roots.root, `${roots.stage}-${number}`))) number += 1;
    if (number > MAX_NUMBER) throw new Error(`No ${roots.stage} profile number is left in ${roots.root}.`);
    return join(roots.root, `${roots.stage}-${number}`);
};

const MAX_CREATE_TRIES = 20;

export const createFolder = (roots: ProfileRoots, name?: string, kind: ProfileKind = DEFAULT_KIND): string => {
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
    retireFolder(roots, dir);
    writeFields(dir, name ? cleanName(name) || null : null, kind);
    return dir;
};

export const deletable = (roots: ProfileRoots, dir: string): string | null => {
    const key = profileKey(dir);
    if (key === profileKey(stageDefault(roots))) return 'The stage default profile cannot be deleted.';
    if (profileKey(dirname(dir)) !== profileKey(roots.root) || numberOf(dir, roots.stage) === null) {
        return `Only numbered profiles in ${roots.root} can be deleted here.`;
    }
    const recorded = recordedStage(dir);
    if (recorded !== null && recorded !== roots.stage) return `${dir} is a ${recorded} profile.`;
    return null;
};

export const removeFolder = (dir: string): void => rmSync(dir, { recursive: true, force: true });
