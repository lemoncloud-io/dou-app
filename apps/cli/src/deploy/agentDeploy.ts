import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const AGENT_DEPLOY_FILE = 'deploy.json';

export interface AgentDeploySwitch {
    on(): boolean;
    set(on: boolean): boolean;
}

const read = (file: string): boolean => {
    try {
        const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
        return (
            typeof parsed === 'object' && parsed !== null && (parsed as Record<string, unknown>).agentDeploy === true
        );
    } catch {
        return false;
    }
};

export const agentDeploySwitch = (dir: string): AgentDeploySwitch => {
    const file = join(dir, AGENT_DEPLOY_FILE);
    return {
        on: () => read(file),
        set(on) {
            mkdirSync(dir, { recursive: true });
            const tmp = `${file}.${process.pid}.tmp`;
            writeFileSync(tmp, `${JSON.stringify({ agentDeploy: on }, null, 2)}\n`, { mode: 0o600 });
            renameSync(tmp, file);
            return read(file);
        },
    };
};
