import { act, renderHook } from '@testing-library/react';
import type { CacheChatView } from '@chatic/bridge-messages';
import { runtime } from '@chatic/runtime-react';

import { useMessageJumpStore } from '../../../stores/useMessageJumpStore';
import { useRoomSearchStore } from '../../../stores/useRoomSearchStore';
import { useRoomSearch } from './useRoomSearch';

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: { useGlobalCacheSearch: jest.fn() },
    })
);
jest.mock('@chatic/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));

const chat = (chatNo: number, overrides: Partial<CacheChatView> = {}): CacheChatView =>
    ({
        id: `room:${chatNo}`,
        channelId: 'room',
        chatNo,
        content: `deploy ${chatNo}`,
        createdAtMs: chatNo * 1000,
        ...overrides,
    }) as CacheChatView;

const search = jest.fn();
const answer = (chats: CacheChatView[]) => search.mockResolvedValue({ channels: [], sites: [], chats });

const settle = async () => {
    await act(async () => {
        jest.advanceTimersByTime(300);
    });
    await act(async () => undefined);
};

const params = { channelId: 'room', cid: 'c1', uid: 'u1', entryKey: 'e1' };

beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    (runtime.data.useGlobalCacheSearch as jest.Mock).mockReturnValue({ search });
    answer([]);
    useMessageJumpStore.setState({ target: null });
    useRoomSearchStore.setState({ lastQueryByRoom: {}, resume: null });
});

afterEach(() => jest.useRealTimers());

describe('useRoomSearch', () => {
    it('opens on the last keyword of the room and scans nothing while closed', async () => {
        useRoomSearchStore.getState().remember(params, 'deploy');
        const { result } = renderHook(() => useRoomSearch(params));
        await settle();
        expect(search).not.toHaveBeenCalled();

        act(() => result.current.open());
        await settle();

        expect(result.current.isOpen).toBe(true);
        expect(result.current.query).toBe('deploy');
        expect(search).toHaveBeenCalledWith('deploy', { cid: 'c1' });
    });

    it('keeps only this room and drops hidden rows and reaction events', async () => {
        answer([chat(4), chat(5, { channelId: 'other' }), chat(6, { hidden: true } as Partial<CacheChatView>)]);
        const { result } = renderHook(() => useRoomSearch(params));
        act(() => result.current.open());
        act(() => result.current.setQuery('deploy'));
        await settle();

        expect(result.current.hits.map(hit => hit.chatNo)).toEqual([4]);
    });

    it('lands the search key on the newest hit once the scan for that keyword answers', async () => {
        answer([chat(4), chat(12), chat(7, { parentId: 'room:4' })]);
        const { result } = renderHook(() => useRoomSearch(params));
        act(() => result.current.open());
        act(() => result.current.setQuery('deploy'));
        act(() => result.current.submit());
        expect(useMessageJumpStore.getState().target).toBeNull();

        await settle();

        expect(useMessageJumpStore.getState().target).toMatchObject({ channelId: 'room', chatNo: 12 });
        expect(result.current.index).toBe(0);
        expect(result.current.hits).toHaveLength(3);
        expect(result.current.steps).toHaveLength(3);
    });

    it('steps older and newer through the feed without running past either end', async () => {
        answer([chat(4), chat(12)]);
        const { result } = renderHook(() => useRoomSearch(params));
        act(() => result.current.open());
        act(() => result.current.setQuery('deploy'));
        await settle();

        expect(result.current.canGoNewer).toBe(false);
        act(() => result.current.older());
        expect(useMessageJumpStore.getState().target?.chatNo).toBe(12);
        act(() => result.current.older());
        expect(useMessageJumpStore.getState().target?.chatNo).toBe(4);
        expect(result.current.canGoOlder).toBe(false);
        act(() => result.current.newer());
        expect(useMessageJumpStore.getState().target?.chatNo).toBe(12);
        expect(result.current.index).toBe(0);
    });

    it('steps onto a thread reply by landing on its root and carries the keyword', async () => {
        answer([chat(4), chat(9, { parentId: 'room:4' })]);
        const { result } = renderHook(() => useRoomSearch(params));
        act(() => result.current.open());
        act(() => result.current.setQuery('deploy'));
        await settle();

        act(() => result.current.older());

        expect(useMessageJumpStore.getState().target).toMatchObject({ chatNo: 4, keyword: 'deploy' });
        expect(result.current.step).toMatchObject({ chatNo: 9, rootNo: 4 });
    });

    it('comes back from a thread on the step it was left on', async () => {
        answer([chat(4), chat(9, { parentId: 'room:4' }), chat(12)]);
        const first = renderHook(() => useRoomSearch(params));
        act(() => first.result.current.open());
        act(() => first.result.current.setQuery('deploy'));
        await settle();
        act(() => first.result.current.older());
        act(() => first.result.current.older());
        expect(first.result.current.step?.chatNo).toBe(9);
        first.unmount();
        expect(useRoomSearchStore.getState().resume).toMatchObject({ query: 'deploy', stepId: 'room:9' });
        useMessageJumpStore.setState({ target: null });

        const { result } = renderHook(() => useRoomSearch({ ...params, restoring: true }));
        await settle();

        expect(result.current.index).toBe(1);
        expect(useMessageJumpStore.getState().target).toMatchObject({ chatNo: 4 });
    });

    it('holds the reply a list pick leaves for, even when the room unmounts in the same tick', async () => {
        answer([chat(4), chat(9, { parentId: 'room:4' }), chat(12)]);
        const first = renderHook(() => useRoomSearch(params));
        act(() => first.result.current.open());
        act(() => first.result.current.setQuery('deploy'));
        await settle();

        const reply = first.result.current.hits.find(hit => hit.chatNo === 9);
        if (!reply) throw new Error('reply hit missing');
        first.result.current.holdStep(reply);
        first.unmount();

        expect(useRoomSearchStore.getState().resume?.stepId).toBe('room:9');
    });

    it("drops a keyword jump still loading when the mode closes, and keeps other rooms' jumps", async () => {
        answer([chat(4)]);
        const { result } = renderHook(() => useRoomSearch(params));
        act(() => result.current.open());
        act(() => result.current.setQuery('deploy'));
        await settle();
        act(() => result.current.older());
        expect(useMessageJumpStore.getState().target).toMatchObject({ chatNo: 4, keyword: 'deploy' });

        act(() => result.current.close());
        expect(useMessageJumpStore.getState().target).toBeNull();

        act(() => result.current.open());
        useMessageJumpStore.getState().request('other', 9, { keyword: 'deploy' });
        act(() => result.current.close());
        expect(useMessageJumpStore.getState().target).toMatchObject({ channelId: 'other' });
    });

    it('stays open with its keyword when the room comes back from a page it was left for', () => {
        const first = renderHook(() => useRoomSearch(params));
        act(() => first.result.current.open());
        act(() => first.result.current.setQuery('deploy'));
        first.unmount();

        const { result } = renderHook(() => useRoomSearch({ ...params, restoring: true }));
        expect(result.current.isOpen).toBe(true);
        expect(result.current.query).toBe('deploy');

        act(() => result.current.close());
        expect(useRoomSearchStore.getState().resume).toBeNull();
        expect(renderHook(() => useRoomSearch({ ...params, restoring: true })).result.current.isOpen).toBe(false);
    });

    it('holds nothing when the room is left with the mode closed', () => {
        renderHook(() => useRoomSearch(params)).unmount();

        expect(useRoomSearchStore.getState().resume).toBeNull();
    });

    it('opens the room plain when it is entered anew rather than returned to', () => {
        useRoomSearchStore.getState().holdOpen({ channelId: 'room', entryKey: 'e1', query: 'deploy' });

        expect(renderHook(() => useRoomSearch(params)).result.current.isOpen).toBe(false);
    });

    it('does not reopen search on a later copy of the room that never had it', () => {
        useRoomSearchStore.getState().holdOpen({ channelId: 'room', entryKey: 'e1', query: 'deploy' });

        const later = renderHook(() => useRoomSearch({ ...params, entryKey: 'e7', restoring: true }));

        expect(later.result.current.isOpen).toBe(false);
        expect(renderHook(() => useRoomSearch({ ...params, restoring: true })).result.current.isOpen).toBe(true);
    });

    it('does not reopen search in a different room', () => {
        useRoomSearchStore.getState().holdOpen({ channelId: 'room', entryKey: 'e1', query: 'deploy' });

        expect(
            renderHook(() => useRoomSearch({ ...params, channelId: 'other', restoring: true })).result.current.isOpen
        ).toBe(false);
    });

    it('starts the reused page for another room from nothing', () => {
        const { result, rerender } = renderHook(props => useRoomSearch(props), { initialProps: params });
        act(() => result.current.open());
        act(() => result.current.setQuery('deploy'));
        act(() => result.current.setListOpen(true));

        rerender({ ...params, channelId: 'other' });

        expect(result.current.isOpen).toBe(false);
        expect(result.current.query).toBe('');
        expect(result.current.isListOpen).toBe(false);
    });

    it('does not jump a room the page moved to with a search key still waiting', async () => {
        answer([chat(4, { channelId: 'other' })]);
        const { result, rerender } = renderHook(props => useRoomSearch(props), { initialProps: params });
        act(() => result.current.open());
        act(() => result.current.setQuery('deploy'));
        act(() => result.current.submit());

        rerender({ ...params, channelId: 'other' });
        await settle();

        expect(useMessageJumpStore.getState().target).toBeNull();
    });
});
