import { hostProfile, liveShellGlobals } from '@chatic/bridge-client';

import { diagnosticsKind } from '../../../config/diagnosticsKind';

import type { ShellGlobals } from '@chatic/bridge-client';
import type { LogApp, LogPlatform } from '@chatic/logger';

type ShellIdentity = Pick<ShellGlobals, 'CHATIC_APP_PLATFORM' | 'CHATIC_APP_APPLICATION'>;

const DESKTOP_SHELL_APPS: ReadonlyMap<string | undefined, LogApp> = new Map([
    ['chatic-desktop-tauri', 'studio'],
    ['chatic-desktop', 'desktop'],
]);

const isPhone = (platform: string | undefined): platform is 'ios' | 'android' =>
    platform === 'ios' || platform === 'android';

const isInShell = (): boolean => diagnosticsKind() === 'shell' || hostProfile().bridge !== null;

export const readLogApp = (globals: ShellIdentity = liveShellGlobals()): LogApp => {
    if (!isInShell()) return 'web';
    if (isPhone(globals.CHATIC_APP_PLATFORM)) return 'mobile';
    return DESKTOP_SHELL_APPS.get(globals.CHATIC_APP_APPLICATION) ?? 'unknown-shell';
};

export const readLogPlatform = (globals: ShellIdentity = liveShellGlobals()): LogPlatform => {
    const injected = globals.CHATIC_APP_PLATFORM;
    if (isPhone(injected)) return diagnosticsKind() === 'shell' ? injected : 'web';
    const desktop = injected === 'desktop' || DESKTOP_SHELL_APPS.has(globals.CHATIC_APP_APPLICATION);
    return desktop && isInShell() ? 'desktop' : 'web';
};
