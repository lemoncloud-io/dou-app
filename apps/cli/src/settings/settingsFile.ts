import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { ALL_ROOMS, TIERS, defaultSettings, openSettings, parseSettings, scopedSettings } from '@chatic/agent-tools';
import type { Place, Settings } from '@chatic/agent-tools';
import { readSession } from '@chatic/runtime/api';

export const settingsPath = (profile: string): string => join(profile, 'settings.json');

export const readRawSettings = (profile: string): Settings => {
    let text: string;
    try {
        text = readFileSync(settingsPath(profile), 'utf8');
    } catch (error) {
        return (error as NodeJS.ErrnoException).code === 'ENOENT' ? openSettings() : defaultSettings();
    }
    return parseSettings(text);
};

const NOWHERE: Place = { cloudId: null, siteId: null };

export const sessionPlace = (): Place => {
    try {
        const server = readSession().context.activeServer;
        return server.kind === 'cloud'
            ? { cloudId: server.cloudId, siteId: server.siteId ?? null }
            : { cloudId: null, siteId: server.siteId ?? null };
    } catch {
        return NOWHERE;
    }
};

export const readSettingsFile =
    (profile: string, place: () => Place = sessionPlace): (() => Settings) =>
    () =>
        scopedSettings(readRawSettings(profile), place());

export const writeSettingsFile = (profile: string, settings: Settings): void => {
    const path = settingsPath(profile);
    const staged = `${path}.tmp`;
    writeFileSync(staged, `${JSON.stringify(settings, null, 4)}\n`, { mode: 0o600 });
    renameSync(staged, path);
};

const rank = (settings: Settings): number => TIERS.indexOf(settings.tier);

const writable = (settings: Settings): Set<string> =>
    new Set(rank(settings) >= TIERS.indexOf('write') ? (settings.writeRooms ?? settings.allowRooms) : []);

const added = (before: Iterable<string>, after: Iterable<string>): boolean => {
    const known = new Set(before);
    if (known.has(ALL_ROOMS)) return false;
    return [...after].some(room => !known.has(room));
};

export const widens = (before: Settings, after: Settings): boolean =>
    rank(after) > rank(before) ||
    added(before.allowRooms, after.allowRooms) ||
    added(writable(before), writable(after)) ||
    after.rateLimit.perMinute > before.rateLimit.perMinute ||
    after.rateLimit.perHour > before.rateLimit.perHour;
