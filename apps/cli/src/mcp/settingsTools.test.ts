import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { settingsTools } from './settingsTools';

const OFF = { tier: 'off', allowRooms: [], rateLimit: { perMinute: 10, perHour: 100 } };

describe('settings_update', () => {
    let profile: string;
    beforeEach(() => {
        profile = mkdtempSync(join(tmpdir(), 'dou-settings-tool-'));
        writeFileSync(join(profile, 'settings.json'), JSON.stringify(OFF));
    });
    afterEach(() => rmSync(profile, { recursive: true, force: true }));

    const tool = () => settingsTools({ profile, place: () => ({ cloudId: 'c1', siteId: 's1' }) })[0];
    const saved = () => JSON.parse(readFileSync(join(profile, 'settings.json'), 'utf8'));

    it('turns access on from off and opens every room without a terminal, keeping no place scope for *', async () => {
        const result = (await tool().handler({ tier: 'write', allowRooms: ['*'], writeRooms: ['*'] })) as {
            widened: boolean;
        };
        expect(result.widened).toBe(true);
        expect(saved()).toMatchObject({ tier: 'write', allowRooms: ['*'], writeRooms: ['*'] });
        expect(saved().scope).toBeUndefined();
    });

    it('narrows to named rooms and scopes them to the current place', async () => {
        await tool().handler({ tier: 'write', allowRooms: ['*'], writeRooms: ['*'] });
        const result = (await tool().handler({ allowRooms: ['r1', 'r2'], writeRooms: ['r1'] })) as { widened: boolean };
        expect(result.widened).toBe(false);
        expect(saved()).toMatchObject({
            allowRooms: ['r1', 'r2'],
            writeRooms: ['r1'],
            scope: { cloudId: 'c1', siteId: 's1' },
        });
    });

    it('saves pushRooms without counting it as wider access', async () => {
        await tool().handler({ tier: 'read', allowRooms: ['r1', 'r2'] });
        const result = (await tool().handler({ pushRooms: ['r1', 'r1'] })) as { widened: boolean };
        expect(result.widened).toBe(false);
        expect(saved()).toMatchObject({ allowRooms: ['r1', 'r2'], pushRooms: ['r1'] });
        await expect(tool().handler({ pushRooms: 'r1' })).rejects.toMatchObject({ code: 'bad_params' });
        expect(tool().inputSchema).toMatchObject({ properties: { pushRooms: { type: 'array' } } });
    });

    it('refuses bad input and leaves the file alone', async () => {
        await expect(tool().handler({})).rejects.toMatchObject({ code: 'bad_params' });
        await expect(tool().handler({ tier: 'root' })).rejects.toMatchObject({ code: 'bad_params' });
        await expect(tool().handler({ allowRooms: 'r1' })).rejects.toMatchObject({ code: 'bad_params' });
        await expect(tool().handler({ allowRooms: ['r1'], writeRooms: ['r2'] })).rejects.toMatchObject({
            code: 'bad_params',
        });
        expect(saved()).toEqual(OFF);
    });

    it('is marked as a local change, not a read and not a post', () => {
        expect(tool().annotations).toEqual({ readOnlyHint: false, destructiveHint: false, openWorldHint: false });
    });
});
