import { roomSearchKey, useRoomSearchStore } from './useRoomSearchStore';

const roomA = { channelId: 'room-a', cid: 'c1', uid: 'u1' };

beforeEach(() => {
    useRoomSearchStore.setState({ lastQueryByRoom: {}, resume: null });
});

describe('useRoomSearchStore', () => {
    it('keeps the keyword of each room apart', () => {
        useRoomSearchStore.getState().remember(roomA, '  deploy ');
        useRoomSearchStore.getState().remember({ ...roomA, channelId: 'room-b' }, 'lunch');

        expect(useRoomSearchStore.getState().lastQueryByRoom).toEqual({
            [roomSearchKey(roomA)]: 'deploy',
            [roomSearchKey({ ...roomA, channelId: 'room-b' })]: 'lunch',
        });
    });

    it('does not hand one account the keyword another account typed in a room with the same id', () => {
        useRoomSearchStore.getState().remember(roomA, 'deploy');

        const { lastQueryByRoom } = useRoomSearchStore.getState();
        expect(lastQueryByRoom[roomSearchKey({ ...roomA, uid: 'u2' })]).toBeUndefined();
        expect(lastQueryByRoom[roomSearchKey({ ...roomA, cid: 'c2' })]).toBeUndefined();
    });

    it('holds a room open in search until released', () => {
        const hold = { channelId: 'room-a', entryKey: 'e1', query: 'deploy' };
        useRoomSearchStore.getState().holdOpen(hold);
        expect(useRoomSearchStore.getState().resume).toEqual(hold);

        useRoomSearchStore.getState().release();
        expect(useRoomSearchStore.getState().resume).toBeNull();
    });

    it('ignores a keyword too short to search, keeping the last real one', () => {
        useRoomSearchStore.getState().remember(roomA, 'deploy');
        useRoomSearchStore.getState().remember(roomA, 'd');

        expect(useRoomSearchStore.getState().lastQueryByRoom).toEqual({ [roomSearchKey(roomA)]: 'deploy' });
    });

    it('forgets the keyword once the box is cleared', () => {
        useRoomSearchStore.getState().remember(roomA, 'deploy');
        useRoomSearchStore.getState().remember(roomA, '');

        expect(useRoomSearchStore.getState().lastQueryByRoom).toEqual({});
    });

    it('keeps the same state object when the keyword did not change', () => {
        useRoomSearchStore.getState().remember(roomA, 'deploy');
        const before = useRoomSearchStore.getState().lastQueryByRoom;

        useRoomSearchStore.getState().remember(roomA, 'deploy ');

        expect(useRoomSearchStore.getState().lastQueryByRoom).toBe(before);
    });
});
