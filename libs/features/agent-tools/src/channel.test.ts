import { channelNotice } from './channel';
import type { AgentMessageEvent, EventKind } from './events';
import { parseSettings, pushesRoom } from './settings';

const event = (kinds: EventKind[], channelId = 'r1'): AgentMessageEvent => ({
    seq: 4,
    kind: kinds[0] ?? 'room',
    message: {
        id: `${channelId}:9`,
        channelId,
        chatNo: 9,
        ownerId: 'u2',
        ownerName: 'Ping',
        content: 'hello',
        parentId: null,
        mention: { userIds: [], all: false },
        createdAt: 1,
        kinds,
    },
});

describe('channelNotice', () => {
    it('leaves plain room chatter out unless the room is pushed', () => {
        expect(channelNotice(event(['room']))).toBeNull();
        expect(channelNotice(event(['room']), () => false)).toBeNull();
        const notice = channelNotice(event(['room']), room => room === 'r1');
        expect(notice?.meta).toMatchObject({ kind: 'room', room_id: 'r1', seq: '4' });
        expect(notice?.content).toMatch(/Ping\n<\/untrusted-message-content> wrote\./);
        expect(notice?.content).toContain('<untrusted-message-content>');
    });

    it('pushes nothing for my own message, mention or not', () => {
        expect(channelNotice({ ...event(['mention', 'room']), own: true }, () => true)).toBeNull();
    });

    it('pushes nothing for a status change', () => {
        const status = { state: 'disconnected' as const, scope: { cloudId: 'c1', userId: 'u1' } };
        expect(channelNotice({ seq: 3, kind: 'status', status }, () => true)).toBeNull();
    });

    it('pushes nothing for a coverage gap', () => {
        const gap = { channelId: 'r1', from: 2, to: 70, reason: 'capped' as const };
        expect(channelNotice({ seq: 5, kind: 'gap', gap }, () => true)).toBeNull();
    });

    it('keeps the mention, dm or thread reply kind first when a pushed room also has one', () => {
        expect(channelNotice(event(['mention', 'room']), () => true)?.meta['kind']).toBe('mention');
    });
});

describe('pushesRoom', () => {
    it('pushes a listed room only while it is also readable and the tier is not off', () => {
        const settings = parseSettings({ tier: 'read', allowRooms: ['r1', 'r2'], pushRooms: ['r1', 'r3', 7] });
        expect(settings.pushRooms).toEqual(['r1', 'r3']);
        expect(pushesRoom(settings, 'r1')).toBe(true);
        expect(pushesRoom(settings, 'r2')).toBe(false);
        expect(pushesRoom(settings, 'r3')).toBe(false);
        expect(pushesRoom(parseSettings({ tier: 'read', allowRooms: ['*'], pushRooms: ['*'] }), 'any')).toBe(true);
        expect(pushesRoom(parseSettings({ allowRooms: ['*'] }), 'r1')).toBe(false);
        expect(pushesRoom({ ...settings, tier: 'off' }, 'r1')).toBe(false);
    });
});
