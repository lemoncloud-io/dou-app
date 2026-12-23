import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DomainChannel, DomainChat } from '@chatic/runtime-react';

import { useMessageSearch } from './useMessageSearch';

const chat = (id: string, channelId: string, fields: Partial<DomainChat> = {}): DomainChat =>
    ({ id, channelId, content: 'budget review', ...fields }) as DomainChat;

const search = vi.fn();
const cacheReadList = vi.fn();
const selection = { selectedCloudId: 'cloud-a' as string | null };
const repositories = { chat: { cacheReadList } };

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        data: {
            useRuntimeRepositories: () => repositories,
            useGlobalCacheSearch: () => ({ search, resolveContext: vi.fn() }),
        },
        session: { useSessionSelection: () => selection },
    })
);

const channels = [{ id: 'C1', name: 'general' } as DomainChannel, { id: 'C2', name: 'random' } as DomainChannel];

const searchFor = (query: string, within = channels) => renderHook(() => useMessageSearch(query, within)).result;

describe('useMessageSearch', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        search.mockResolvedValue({ chats: [], channels: [], sites: [] });
        cacheReadList.mockResolvedValue({ list: [chat('any', 'C1')] });
        selection.selectedCloudId = 'cloud-a';
    });

    it("asks the selected cloud's cache for the newest 200 matches", async () => {
        searchFor(' Budget ');

        await waitFor(() => expect(search).toHaveBeenCalledWith('budget', { cid: 'cloud-a', chatLimit: 200 }));
    });

    it('asks the relay when no cloud is selected', async () => {
        selection.selectedCloudId = null;
        searchFor('budget');

        await waitFor(() => expect(search).toHaveBeenCalledWith('budget', { cid: 'default', chatLimit: 200 }));
    });

    it("puts no limit on a search in one room, so other rooms' newer matches cannot push its own out", async () => {
        search.mockResolvedValue({ chats: [chat('newer', 'C2'), chat('mine', 'C1')] });
        const result = searchFor('budget', [channels[0]]);

        await waitFor(() => expect(result.current.results).toHaveLength(1));
        expect(search).toHaveBeenCalledWith('budget', { cid: 'cloud-a' });
        expect(result.current.results[0].matches.map(({ id }) => id)).toEqual(['mine']);
    });

    it('groups matches by channel in the order the search returned them', async () => {
        search.mockResolvedValue({
            chats: [
                chat('5', 'C2'),
                chat('4', 'C1'),
                chat('3', 'C1'),
                chat('2', 'C1', { parentId: '1' }),
                chat('1', 'C1'),
            ],
        });
        const result = searchFor('budget');

        await waitFor(() => expect(result.current.results).toHaveLength(2));
        expect(
            result.current.results.map(({ channel, matches, matchCount }) => [
                channel.id,
                matches.map(({ id }) => id),
                matchCount,
            ])
        ).toEqual([
            ['C2', ['5'], 1],
            ['C1', ['4', '3', '2'], 4],
        ]);
    });

    it('leaves out deleted rows, reaction events, other channels and messages from before I joined', async () => {
        search.mockResolvedValue({
            chats: [
                chat('gone', 'C1', { hidden: true }),
                chat('react', 'C1', { subType: 'reaction' }),
                chat('elsewhere', 'C9'),
                chat('before', 'J1', { chatNo: 10 }),
                chat('after', 'J1', { chatNo: 11 }),
            ],
        });
        const joined = { id: 'J1', $join: { joinedNo: 10 } } as DomainChannel;
        const result = searchFor('budget', [...channels, joined]);

        await waitFor(() => expect(result.current.results).toHaveLength(1));
        expect(result.current.results[0].matches.map(({ id }) => id)).toEqual(['after']);
    });

    it('says whether this device has any message to search', async () => {
        const some = searchFor('nothing like this');
        await waitFor(() => expect(cacheReadList).toHaveBeenCalled());
        await waitFor(() => expect(some.current.isSearching).toBe(false));
        expect(some.current.nothingLoaded).toBe(false);

        cacheReadList.mockResolvedValue({ list: [] });
        const none = searchFor('nothing like that');
        await waitFor(() => expect(none.current.nothingLoaded).toBe(true));
    });

    it('reports a failed search instead of an empty one', async () => {
        search.mockRejectedValue(new Error('locked'));
        const result = searchFor('budget');

        await waitFor(() => expect(result.current.failed).toBe(true));
        expect(result.current.isSearching).toBe(false);
        expect(result.current.nothingLoaded).toBe(false);
    });

    it('searches nothing under two letters', () => {
        const result = searchFor('b');

        expect(result.current).toEqual({ results: [], nothingLoaded: false, failed: false, isSearching: false });
        expect(search).not.toHaveBeenCalled();
    });
});
