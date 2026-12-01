import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { defaultSettings, parseSettings } from '@chatic/agent-tools';

import { readRawSettings, readSettingsFile, settingsPath, widens, writeSettingsFile } from './settingsFile';

describe('the settings file', () => {
    let profile: string;
    beforeEach(() => {
        profile = mkdtempSync(join(tmpdir(), 'dou-settings-'));
    });
    afterEach(() => rmSync(profile, { recursive: true, force: true }));

    it('writes atomically with mode 0600 and reads back', () => {
        const settings = parseSettings({ tier: 'read', allowRooms: ['r1'], scope: { cloudId: 'c1' } });
        writeSettingsFile(profile, settings);
        expect(readRawSettings(profile)).toEqual(settings);
        expect(readFileSync(settingsPath(profile), 'utf8').endsWith('\n')).toBe(true);
        if (process.platform !== 'win32') expect(statSync(settingsPath(profile)).mode & 0o777).toBe(0o600);
    });

    it('gives the gate empty room lists when the session left the scoped place', () => {
        writeSettingsFile(profile, parseSettings({ tier: 'read', allowRooms: ['r1'], scope: { cloudId: 'c1' } }));
        expect(readSettingsFile(profile, () => ({ cloudId: 'c1', siteId: null }))().allowRooms).toEqual(['r1']);
        expect(readSettingsFile(profile, () => ({ cloudId: 'c2', siteId: null }))().allowRooms).toEqual([]);
    });

    it('tells a widening change from a narrowing one', () => {
        const base = parseSettings({ tier: 'read', allowRooms: ['r1', 'r2'] });
        expect(widens(base, { ...base, tier: 'write' })).toBe(true);
        expect(widens(base, { ...base, allowRooms: ['r1', 'r3'] })).toBe(true);
        expect(widens(base, { ...base, allowRooms: ['r1'] })).toBe(false);
        expect(widens(base, { ...base, tier: 'off' })).toBe(false);
        const writing = parseSettings({ tier: 'write', allowRooms: ['r1', 'r2'], writeRooms: ['r1'] });
        expect(widens(writing, { ...writing, writeRooms: ['r1', 'r2'] })).toBe(true);
        expect(widens(writing, { ...writing, writeRooms: [] })).toBe(false);
        expect(widens(writing, { ...writing, writeRooms: undefined })).toBe(true);
        expect(widens(base, { ...base, rateLimit: { perMinute: 20, perHour: 100 } })).toBe(true);
        expect(widens(defaultSettings(), defaultSettings())).toBe(false);
    });
});
