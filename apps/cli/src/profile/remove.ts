import { basename } from 'node:path';

import { AgentToolError } from '@chatic/agent-tools';

import { profileKey } from '../connect/claude';
import { deletable } from './folders';
import type { ProfileRoots } from './folders';

export interface DeleteChecks {
    defaultDir: string;
    studioHosts: (dir: string) => Promise<boolean>;
    engineRuns: (dir: string) => Promise<boolean>;
    serviceServes?: (dir: string) => boolean;
}

export const deleteRefusal = async (
    roots: ProfileRoots,
    dir: string,
    { defaultDir, studioHosts, engineRuns, serviceServes = () => false }: DeleteChecks
): Promise<AgentToolError | null> => {
    const refused = deletable(roots, dir);
    if (refused) return new AgentToolError('not_allowed', refused);
    if (profileKey(dir) === profileKey(defaultDir)) {
        return new AgentToolError('not_allowed', 'Make another profile the default first.');
    }
    if (serviceServes(dir)) {
        return new AgentToolError(
            'profile_running',
            `The background service runs ${basename(dir)}. Stop it with dou ${roots.stage === 'dev' ? '--dev ' : ''}stop --profile ${dir} first.`
        );
    }
    if (await studioHosts(dir)) {
        return new AgentToolError('profile_running', `DoU Studio has ${basename(dir)} open. Quit Studio first.`);
    }
    if (await engineRuns(dir)) {
        return new AgentToolError(
            'profile_running',
            `The engine of ${basename(dir)} is running. Stop that dou serve first.`
        );
    }
    return null;
};
