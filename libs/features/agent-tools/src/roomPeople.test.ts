import { isRoomOwner } from './roomPeople';

describe('isRoomOwner', () => {
    it('goes by the role in the join when the server sent one', () => {
        const room = { stereo: 'private', ownerId: 'u1' };
        expect(isRoomOwner(room, { userId: 'u2', stereo: 'owner' }, 'u2')).toBe(true);
        expect(isRoomOwner(room, { userId: 'u1', stereo: 'member' }, 'u1')).toBe(false);
        expect(isRoomOwner(room, { userId: 'u1', stereo: '' }, 'u1')).toBe(false);
    });

    it('goes by the creator of the room when the join names no role', () => {
        const room = { stereo: 'public', ownerId: 'u1' };
        expect(isRoomOwner(room, { userId: 'u1' }, 'u1')).toBe(true);
        expect(isRoomOwner(room, undefined, 'u1')).toBe(true);
        expect(isRoomOwner(room, undefined, 'u2')).toBe(false);
        expect(isRoomOwner({ stereo: 'public' }, undefined, 'u1')).toBe(false);
    });

    it('names no owner in a 1:1 or in my own room', () => {
        expect(isRoomOwner({ stereo: 'dm', ownerId: 'u1' }, { userId: 'u1', stereo: 'owner' }, 'u1')).toBe(false);
        expect(isRoomOwner({ stereo: 'self', ownerId: 'u1' }, undefined, 'u1')).toBe(false);
    });
});
