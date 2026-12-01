import { homedir } from 'node:os';

import { execFileRunner } from './launchd';
import type { Exec } from './launchd';

export interface ServiceHost {
    platform: NodeJS.Platform;
    home: string;
    uid: number;
    exec: Exec;
    execPath: string;
    argv1: string | undefined;
}

export const MACOS_ONLY = 'dou start runs on macOS only; run dou serve in the foreground';

export const defaultServiceHost = (): ServiceHost => ({
    platform: process.platform,
    home: homedir(),
    uid: process.getuid?.() ?? 0,
    exec: execFileRunner,
    execPath: process.execPath,
    argv1: process.argv[1],
});
