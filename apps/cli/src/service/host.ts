import { homedir } from 'node:os';

import { execFileRunner } from './launchd';
import type { Exec } from './launchd';
import { launchDetached } from './windows';
import type { Launch } from './windows';

export interface ServiceHost {
    platform: NodeJS.Platform;
    home: string;
    uid: number;
    exec: Exec;
    execPath: string;
    argv1: string | undefined;
    user?: string;
    launch?: Launch;
    unloadWaitMs?: number;
}

export const SERVICE_PLATFORMS: ReadonlySet<NodeJS.Platform> = new Set(['darwin', 'win32']);

export const runsInBackground = (platform: NodeJS.Platform): boolean => SERVICE_PLATFORMS.has(platform);

export const UNSUPPORTED_PLATFORM = 'dou start runs on macOS and Windows only; run dou serve in the foreground';

const windowsUser = (): string | undefined => {
    const { USERDOMAIN: domain, USERNAME: name } = process.env;
    if (!name) return undefined;
    return domain ? `${domain}\\${name}` : name;
};

const windowsFields = (): Pick<ServiceHost, 'user' | 'launch'> => {
    if (process.platform !== 'win32') return {};
    const user = windowsUser();
    return user === undefined ? { launch: launchDetached } : { user, launch: launchDetached };
};

export const defaultServiceHost = (): ServiceHost => ({
    platform: process.platform,
    home: homedir(),
    uid: process.getuid?.() ?? 0,
    exec: execFileRunner,
    execPath: process.execPath,
    argv1: process.argv[1],
    ...windowsFields(),
});
