import { renderHook, waitFor } from '@testing-library/react';

import { runtime, type DomainChat } from '@chatic/runtime-react';

import { useChannelHeadRefresh } from './useChannelHeadRefresh';
import { useChats } from './useRoomChats';
import { useForegroundChatRefresh } from './useForegroundChatRefresh';

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: {
            useRuntimeRepositories: jest.fn(),
            useChatFeed: jest.fn(),
        },
        session: {
            useSessionIdentity: jest.fn(),
        },
    })
);

jest.mock('./useForegroundChatRefresh', () => ({ useForegroundChatRefresh: jest.fn() }));
jest.mock('./useChannelHeadRefresh', () => ({ useChannelHeadRefresh: jest.fn() }));

const chat = (fields: Partial<DomainChat>): DomainChat => fields as unknown as DomainChat;

const feed = (overrides: Partial<runtime.data.ChatFeed> = {}): runtime.data.ChatFeed =>
    ({
        chats: [],
        cachedNewestNo: 0,
        isCacheRead: true,
        isLoading: false,
        isCacheLoading: false,
        loadFailed: false,
        retryLoad: jest.fn(),
        ...overrides,
    }) as unknown as runtime.data.ChatFeed;

const useChatFeed = runtime.data.useChatFeed as jest.Mock;

beforeEach(() => {
    jest.clearAllMocks();
    (runtime.data.useRuntimeRepositories as jest.Mock).mockReturnValue({
        user: {
            cacheRead: async (id: string) => (id === 'u-left' ? { id, name: 'Bob' } : null),
            observeList: (_query: unknown, cb: (result: unknown) => void) => {
                cb({ list: [{ id: 'u1', name: 'Alice' }] });
                return () => undefined;
            },
        },
    });
    (runtime.session.useSessionIdentity as jest.Mock).mockReturnValue({ userId: 'me' });
    useChatFeed.mockReturnValue(feed());
});

describe('useChats — the web room over the feed core', () => {
    it('sorts oldest first and maps owner, system, name and time', () => {
        useChatFeed.mockReturnValue(
            feed({
                chats: [
                    chat({ id: 'b', chatNo: 2, ownerId: 'me', stereo: 'user', createdAtMs: 200 }),
                    chat({ id: 'a', chatNo: 1, ownerId: 'u1', stereo: 'system', createdAtMs: 100 }),
                ],
            })
        );

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        const [first, second] = result.current.messages;
        expect(first.chatNo).toBe(1);
        expect(first.isOwner).toBe(false);
        expect(first.isSystem).toBe(true);
        expect(first.ownerName).toBe('Alice');
        expect(first.timestamp.getTime()).toBe(100);
        expect(second.chatNo).toBe(2);
        expect(second.isOwner).toBe(true);
        expect(second.isSystem).toBe(false);
    });

    it('names an author who has left the room by their own record', async () => {
        useChatFeed.mockReturnValue(
            feed({ chats: [chat({ id: 'a', chatNo: 1, ownerId: 'u-left', stereo: 'user', createdAtMs: 100 })] })
        );

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await waitFor(() => expect(result.current.messages[0].ownerName).toBe('Bob'));
    });

    it("hides my own system rows and keeps other people's", () => {
        useChatFeed.mockReturnValue(
            feed({
                chats: [
                    chat({ id: 'a', chatNo: 1, ownerId: 'u1', stereo: 'system', createdAtMs: 100 }),
                    chat({ id: 'b', chatNo: 2, ownerId: 'me', stereo: 'system', createdAtMs: 200 }),
                    chat({ id: 'c', chatNo: 3, ownerId: 'me', stereo: 'user', createdAtMs: 300 }),
                ],
            })
        );

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(result.current.messages.map(m => m.id)).toEqual(['a', 'c']);
    });

    it('hides reaction events and thread replies from the messages, and keeps them in rawChats', () => {
        useChatFeed.mockReturnValue(
            feed({
                chats: [
                    chat({ id: 'a', chatNo: 1, ownerId: 'u1', stereo: 'user', createdAtMs: 100 }),
                    chat({
                        id: 'b',
                        chatNo: 2,
                        ownerId: 'u1',
                        stereo: 'system',
                        subType: 'reaction',
                        createdAtMs: 200,
                    }),
                    chat({ id: 'c', chatNo: 3, ownerId: 'u1', stereo: 'user', parentId: '1', createdAtMs: 300 }),
                ],
            })
        );

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(result.current.messages.map(m => m.id)).toEqual(['a']);
        expect(result.current.rawChats.map(c => c.id)).toEqual(['a', 'b', 'c']);
    });

    it('sorts an unsent row (no server chatNo) to the newest end', () => {
        useChatFeed.mockReturnValue(
            feed({
                chats: [
                    chat({ id: 'p', chatNo: 0, ownerId: 'me', stereo: 'user', isPending: true, createdAtMs: 300 }),
                    chat({ id: 'a', chatNo: 1, ownerId: 'me', stereo: 'user', createdAtMs: 100 }),
                    chat({ id: 'b', chatNo: 2, ownerId: 'me', stereo: 'user', createdAtMs: 200 }),
                ],
            })
        );

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(result.current.messages.map(m => m.id)).toEqual(['a', 'b', 'p']);
    });

    it('is empty when nothing is left to show, though the feed holds hidden rows', () => {
        useChatFeed.mockReturnValue(
            feed({ chats: [chat({ id: 'b', chatNo: 2, ownerId: 'me', stereo: 'system', createdAtMs: 200 })] })
        );

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(result.current.isEmpty).toBe(true);
    });

    it('is neither empty while the feed loads nor when its first page failed', () => {
        useChatFeed.mockReturnValue(feed({ isLoading: true }));
        const { result, rerender } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        expect(result.current.isEmpty).toBe(false);

        useChatFeed.mockReturnValue(feed({ loadFailed: true }));
        rerender();
        expect(result.current.isEmpty).toBe(false);
        expect(result.current.loadFailed).toBe(true);
    });

    it('passes the feed parameters through, and the channel record number to the head refresh only', () => {
        const readingHistoryRef = { current: false };
        useChatFeed.mockReturnValue(feed({ cachedNewestNo: 6, isCacheRead: true }));

        renderHook(() => useChats({ channelId: 'c1', limit: 100, joinedNo: 3, readingHistoryRef, channelChatNo: 9 }));

        expect(useChatFeed).toHaveBeenLastCalledWith({ channelId: 'c1', limit: 100, joinedNo: 3, readingHistoryRef });
        expect(useChannelHeadRefresh).toHaveBeenLastCalledWith({
            channelId: 'c1',
            channelChatNo: 9,
            cachedNewestNo: 6,
            isCacheRead: true,
        });
        expect(useForegroundChatRefresh).toHaveBeenLastCalledWith('c1');
    });
});
