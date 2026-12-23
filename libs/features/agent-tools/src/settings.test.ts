import { DEFAULT_RATE_LIMIT, allowsWrite, parseSettings, scopedSettings } from './settings';

describe('parseSettings', () => {
    it('a missing, broken or non-object input means tier off with the default limits', () => {
        for (const input of [undefined, null, '{ not json', 42, []]) {
            expect(parseSettings(input)).toEqual({ tier: 'off', allowRooms: [], rateLimit: DEFAULT_RATE_LIMIT });
        }
    });

    it('an object without a tier is tier off', () => {
        expect(parseSettings('{}').tier).toBe('off');
        expect(parseSettings({ allowRooms: ['r1'] })).toEqual({
            tier: 'off',
            allowRooms: ['r1'],
            rateLimit: DEFAULT_RATE_LIMIT,
        });
    });

    it('an unknown tier fails closed to off', () => {
        expect(parseSettings({ tier: 'root' }).tier).toBe('off');
        expect(parseSettings('{"tier":"root"}').tier).toBe('off');
    });

    it('reads the settings.json shape of dou-control', () => {
        const parsed = parseSettings(
            JSON.stringify({ tier: 'write', allowRooms: ['r1', 7], rateLimit: { perMinute: 2, perHour: -1 } })
        );
        expect(parsed).toEqual({
            tier: 'write',
            allowRooms: ['r1'],
            rateLimit: { perMinute: 2, perHour: DEFAULT_RATE_LIMIT.perHour },
        });
    });

    it('reads writeRooms and scope, dropping values of the wrong type', () => {
        const parsed = parseSettings({
            tier: 'write',
            allowRooms: ['r1', 'r2'],
            writeRooms: ['r1', 3],
            scope: { cloudId: 'c1', siteId: 9 },
        });
        expect(parsed.writeRooms).toEqual(['r1']);
        expect(parsed.scope).toEqual({ cloudId: 'c1' });
        expect(parseSettings({ tier: 'read' })).not.toHaveProperty('writeRooms');
    });

    it('empties the room lists when the session sits in another cloud or place than the scope', () => {
        const base = parseSettings({
            tier: 'write',
            allowRooms: ['r1'],
            writeRooms: ['r1'],
            scope: { cloudId: 'c1', siteId: 's1' },
        });
        expect(scopedSettings(base, { cloudId: 'c1', siteId: 's1' })).toBe(base);
        expect(scopedSettings(base, { cloudId: 'c2', siteId: 's1' })).toMatchObject({
            allowRooms: [],
            writeRooms: [],
            pushRooms: [],
        });
        expect(scopedSettings(base, { cloudId: 'c1', siteId: null })).toMatchObject({ allowRooms: [] });
        const unscoped = parseSettings({ tier: 'write', allowRooms: ['r1'] });
        expect(scopedSettings(unscoped, { cloudId: 'c9', siteId: null })).toBe(unscoped);
    });

    it('allows a write only for a write tier and a room in both lists', () => {
        const split = parseSettings({ tier: 'write', allowRooms: ['r1', 'r2'], writeRooms: ['r1'] });
        expect(allowsWrite(split, 'r1')).toBe(true);
        expect(allowsWrite(split, 'r2')).toBe(false);
        expect(allowsWrite({ ...split, tier: 'read' }, 'r1')).toBe(false);
    });
});
