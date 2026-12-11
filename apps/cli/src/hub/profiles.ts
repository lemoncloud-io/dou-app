import { basename, isAbsolute, resolve } from 'node:path';

import { AgentToolError } from '@chatic/agent-tools';

import { defaultConnectEnv, disconnectProfile, profileKey } from '../connect/claude';
import { disconnectCodex } from '../connect/codex';
import { shellLink } from '../mcp/shellLink';
import { labelOf, removeFolder } from '../profile/folders';
import type { ProfileRoots } from '../profile/folders';
import { studioShell } from './engineStart';

export interface ProfileRef {
    dir: string;
    folder: string;
    label: string;
}

export const resolveRef = (ref: string, known: string[], roots: ProfileRoots): string => {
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

export interface StudioView {
    studio: string | null;
    dirs: string[];
}

export const studioView = async (candidates: string[]): Promise<StudioView> => {
    const studio = await studioShell(candidates);
    if (!studio) return { studio: null, dirs: [] };
    try {
        const listed = (await shellLink(studio)('profiles.list')) as { profiles?: { dir?: unknown }[] };
        const dirs = (listed.profiles ?? [])
            .map(entry => entry.dir)
            .filter((dir): dir is string => typeof dir === 'string' && !!dir);
        return { studio, dirs };
    } catch {
        return { studio, dirs: [] };
    }
};

export const removeProfile = async (dir: string): Promise<void> => {
    const env = defaultConnectEnv();
    await disconnectProfile(env, dir).catch(() => []);
    await disconnectCodex(env, dir).catch(() => undefined);
    removeFolder(dir);
};
