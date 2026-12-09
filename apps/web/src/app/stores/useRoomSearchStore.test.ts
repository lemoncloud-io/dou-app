import { roomSearchKey, roomSearchPath, useRoomSearchStore } from './useRoomSearchStore';

const roomA = { channelId: 'room-a', cid: 'c1', uid: 'u1' };

beforeEach(() => {
    useRoomSearchStore.setState({ lastQueryByRoom: {} });
});

describe('useRoomSearchStore', () => {
    it('opens a room search on the room cloud with no keyword before anything was searched there', () => {
        expect(roomSearchPath('/search', roomA)).toBe('/search?channel=room-a&cid=c1');
    });

    it('reopens a room search with the last keyword of that room only', () => {
        useRoomSearchStore.getState().remember(roomA, '  deploy ');
        useRoomSearchStore.getState().remember({ ...roomA, channelId: 'room-b' }, 'lunch');

        expect(roomSearchPath('/search', roomA)).toBe('/search?channel=room-a&cid=c1&q=deploy');
        expect(roomSearchPath('/search', { ...roomA, channelId: 'room-b' })).toBe(
            '/search?channel=room-b&cid=c1&q=lunch'
        );
        expect(roomSearchPath('/search', { ...roomA, channelId: 'room-c' })).toBe('/search?channel=room-c&cid=c1');
    });

    it('does not hand one account the keyword another account typed in a room with the same id', () => {
        useRoomSearchStore.getState().remember(roomA, 'deploy');

        expect(roomSearchPath('/search', { ...roomA, uid: 'u2' })).toBe('/search?channel=room-a&cid=c1');
        expect(roomSearchPath('/search', { ...roomA, cid: 'c2' })).toBe('/search?channel=room-a&cid=c2');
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
