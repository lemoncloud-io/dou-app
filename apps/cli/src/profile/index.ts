import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import type { Stage } from '../stage/presets';

export const defaultProfile = (stage: Stage): string => join(homedir(), '.dou', stage);

export const resolveProfile = (profile: string | undefined, stage: Stage = 'prod'): string =>
    resolve(profile ?? defaultProfile(stage));

export const PROFILE_ENV_FILE = 'dou.env';

export const profileEnvFile = (profile: string): string | undefined => {
    const file = join(profile, PROFILE_ENV_FILE);
    return existsSync(file) ? file : undefined;
};

export const nodeDataDirectory = (profile: string): string => join(profile, 'node');

export const DEVICE_ID_FILE = 'device-id';

export const readProfileDeviceId = (profile: string): string | null => {
    const file = join(profile, DEVICE_ID_FILE);
    if (!existsSync(file)) return null;
    return readFileSync(file, 'utf8').trim() || null;
};

export const STAGE_FILE = 'stage';

export const claimStage = (profile: string, stage: Stage): void => {
    mkdirSync(profile, { recursive: true, mode: 0o700 });
    const file = join(profile, STAGE_FILE);
    if (!existsSync(file)) {
        writeFileSync(file, `${stage}\n`, { mode: 0o600 });
        return;
    }
    const recorded = readFileSync(file, 'utf8').trim();
    if (recorded === stage) return;
    const fix = stage === 'dev' ? 'run it without --dev' : 'add --dev';
    throw new Error(`${profile} is a ${recorded} profile; ${fix}, or use another --profile`);
};
