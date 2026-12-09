import { act, renderHook, waitFor } from '@testing-library/react';

import { runtime } from '@chatic/runtime-react';

import { useCloudSessionCatalog } from '../../../hooks/useCloudCatalog';
import { logger } from '@chatic/logger';

import { useInvitedClouds } from '../../../hooks/useInvitedClouds';
import { useGlobalSearch } from './useGlobalSearch';

jest.mock('../../../hooks/useCloudCatalog', () => ({ useCloudSessionCatalog: jest.fn() }));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: {
            useGlobalCacheSearch: jest.fn(),
            useRuntimeRepositories: () => ({ cloud: { observeList: () => () => undefined } }),
        },
        session: {
            useSessionSelection: jest.fn(() => ({ selectedCloudId: 'cloud-a' })),
        },
    })
);

jest.mock('@chatic/logger', () => ({
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock('../../../hooks/useInvitedClouds', () => ({ useInvitedClouds: jest.fn() }));

const search = jest.fn();

beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    search.mockResolvedValue({ channels: [], sites: [], chats: [] });
    (runtime.data.useGlobalCacheSearch as jest.Mock).mockReturnValue({ search });
    (useCloudSessionCatalog as jest.Mock).mockReturnValue({ clouds: [] });
    (runtime.session.useSessionSelection as jest.Mock).mockReturnValue({ selectedCloudId: 'cloud-a' });
    (useInvitedClouds as jest.Mock).mockReturnValue({ invitedClouds: [], hasInvitedClouds: false });
});

afterEach(() => {
    jest.useRealTimers();
});

describe('useGlobalSearch', () => {
    it('does not call the search source for a query shorter than 2 characters', async () => {
        renderHook(() => useGlobalSearch('l'));
        act(() => jest.advanceTimersByTime(300));

        expect(search).not.toHaveBeenCalled();
    });

    it('flags a 1-character query as too short without treating an empty query as too short', () => {
        const { result: shortResult } = renderHook(() => useGlobalSearch('l'));
        act(() => jest.advanceTimersByTime(300));
        expect(shortResult.current.isQueryTooShort).toBe(true);

        const { result: emptyResult } = renderHook(() => useGlobalSearch(''));
        act(() => jest.advanceTimersByTime(300));
        expect(emptyResult.current.isQueryTooShort).toBe(false);
    });

    it('debounces the search call by 300ms', async () => {
        const { rerender } = renderHook(({ query }) => useGlobalSearch(query), { initialProps: { query: '' } });

        rerender({ query: 'le' });
        act(() => jest.advanceTimersByTime(100));
        rerender({ query: 'lem' });
        act(() => jest.advanceTimersByTime(100));
        rerender({ query: 'lemon' });

        expect(search).not.toHaveBeenCalled();

        act(() => jest.advanceTimersByTime(300));
        await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
        expect(search).toHaveBeenCalledWith('lemon', { cid: 'cloud-a' });
    });

    it('scopes the scan to the relay partition when no cloud is selected', async () => {
        (runtime.session.useSessionSelection as jest.Mock).mockReturnValue({ selectedCloudId: null });

        renderHook(() => useGlobalSearch('lemon'));
        act(() => jest.advanceTimersByTime(300));

        await waitFor(() => expect(search).toHaveBeenCalledWith('lemon', { cid: 'default' }));
    });

    it('assembles results from the cache search source, capped per section', async () => {
        search.mockResolvedValue({
            channels: Array.from({ length: 25 }, (_, i) => ({ id: `ch-${i}`, name: `Channel ${i}` })),
            sites: [{ id: 'site-1', name: 'Lemon HQ' }],
            chats: Array.from({ length: 35 }, (_, i) => ({ id: `chat-${i}`, content: `msg ${i}` })),
        });

        const { result } = renderHook(() => useGlobalSearch('lemon'));
        act(() => jest.advanceTimersByTime(300));

        await waitFor(() => expect(result.current.isSearching).toBe(false));

        expect(result.current.results.channels).toHaveLength(20);
        expect(result.current.results.messages).toHaveLength(30);
        expect(result.current.results.places).toHaveLength(1);
        expect(result.current.hasResults).toBe(true);
    });

    it('keeps only the scoped room messages, filtered before the cap', async () => {
        search.mockResolvedValue({
            channels: [{ id: 'ch-1', name: 'lemon room' }],
            sites: [{ id: 'site-1', name: 'lemon HQ' }],
            chats: [
                ...Array.from({ length: 40 }, (_, i) => ({
                    id: `other-${i}`,
                    channelId: 'room-b',
                    content: `lemon ${i}`,
                })),
                ...Array.from({ length: 3 }, (_, i) => ({
                    id: `mine-${i}`,
                    channelId: 'room-a',
                    content: `lemon ${i}`,
                })),
            ],
        });
        (useCloudSessionCatalog as jest.Mock).mockReturnValue({ clouds: [{ id: 'cloud-a', name: 'lemon cloud' }] });

        const { result } = renderHook(() => useGlobalSearch('lemon', { channelId: 'room-a' }));
        act(() => jest.advanceTimersByTime(300));

        await waitFor(() => expect(result.current.isSearching).toBe(false));

        expect(result.current.results.messages.map(chat => chat.id)).toEqual(['mine-0', 'mine-1', 'mine-2']);
        expect(result.current.results.clouds).toEqual([]);
        expect(result.current.results.places).toEqual([]);
        expect(result.current.results.channels).toEqual([]);
    });

    it('scans the cloud the room belongs to, not the selected one', async () => {
        search.mockResolvedValue({ channels: [], sites: [], chats: [] });

        const { result } = renderHook(() => useGlobalSearch('lemon', { channelId: 'room-a', cid: 'cloud-b' }));
        act(() => jest.advanceTimersByTime(300));

        await waitFor(() => expect(result.current.isSearching).toBe(false));
        expect(search).toHaveBeenCalledWith('lemon', { cid: 'cloud-b' });
    });

    it('drops reaction events from the results', async () => {
        search.mockResolvedValue({
            channels: [],
            sites: [],
            chats: [
                { id: 'reaction', content: '👍👍', subType: 'reaction' },
                { id: 'message', content: '👍👍 nice' },
            ],
        });

        const { result } = renderHook(() => useGlobalSearch('👍👍'));
        act(() => jest.advanceTimersByTime(300));

        await waitFor(() => expect(result.current.isSearching).toBe(false));

        expect(result.current.results.messages.map(chat => chat.id)).toEqual(['message']);
    });

    it('drops deleted messages from the results before capping them', async () => {
        search.mockResolvedValue({
            channels: [],
            sites: [],
            chats: [
                ...Array.from({ length: 5 }, (_, i) => ({ id: `gone-${i}`, content: `lemon ${i}`, hidden: true })),
                { id: 'gone-wire', content: 'lemon wire', hidden: 1 },
                ...Array.from({ length: 35 }, (_, i) => ({ id: `chat-${i}`, content: `lemon ${i}` })),
            ],
        });

        const { result } = renderHook(() => useGlobalSearch('lemon'));
        act(() => jest.advanceTimersByTime(300));

        await waitFor(() => expect(result.current.isSearching).toBe(false));

        const ids = result.current.results.messages.map(chat => chat.id);
        expect(ids).toHaveLength(30);
        expect(ids.some(id => id.startsWith('gone-'))).toBe(false);
        expect(ids[0]).toBe('chat-0');
    });

    it('matches cloud names case-insensitively from the catalog + invited caches, without calling the cache search source for them', async () => {
        (useCloudSessionCatalog as jest.Mock).mockReturnValue({
            clouds: [{ id: 'c1', cid: 'c1', name: 'Lemon Cloud' }],
        });
        (useInvitedClouds as jest.Mock).mockReturnValue({
            invitedClouds: [{ id: 'c2', cid: 'c2', name: 'Other' }],
            hasInvitedClouds: true,
        });

        const { result } = renderHook(() => useGlobalSearch('LEMON'));
        act(() => jest.advanceTimersByTime(300));
        await waitFor(() => expect(result.current.isSearching).toBe(false));

        expect(result.current.results.clouds.map(c => c.id)).toEqual(['c1']);
    });

    it('searches once even when the cloud sources hand back a new array identity on every render', async () => {
        (useCloudSessionCatalog as jest.Mock).mockImplementation(() => ({
            clouds: [{ id: 'c1', cid: 'c1', name: 'Lemon Cloud' }],
        }));
        (useInvitedClouds as jest.Mock).mockImplementation(() => ({
            invitedClouds: [{ id: 'c2', cid: 'c2', name: 'Other' }],
            hasInvitedClouds: true,
        }));
        search.mockResolvedValue({ channels: [{ id: 'ch-1', name: 'Lemon' }], sites: [], chats: [] });

        const { result } = renderHook(() => useGlobalSearch('lemon'));
        act(() => jest.advanceTimersByTime(300));
        await waitFor(() => expect(result.current.isSearching).toBe(false));

        await act(async () => {
            jest.advanceTimersByTime(1000);
        });

        expect(search).toHaveBeenCalledTimes(1);
        expect(result.current.results.clouds.map(c => c.id)).toEqual(['c1']);
        expect(result.current.results.channels).toHaveLength(1);
    });

    it('clears results once the query drops back below the minimum length', async () => {
        search.mockResolvedValue({
            channels: [{ id: 'ch-1', name: 'Lemon' }],
            sites: [],
            chats: [],
        });

        const { result, rerender } = renderHook(({ query }) => useGlobalSearch(query), {
            initialProps: { query: 'lemon' },
        });
        act(() => jest.advanceTimersByTime(300));
        await waitFor(() => expect(result.current.hasResults).toBe(true));

        rerender({ query: 'l' });
        act(() => jest.advanceTimersByTime(300));

        expect(result.current.hasResults).toBe(false);
        expect(result.current.results).toEqual({ clouds: [], places: [], channels: [], messages: [] });
    });

    it('falls back to cloud-name-only results and logs when the cache search source rejects (e.g. a native bridge failure)', async () => {
        (useCloudSessionCatalog as jest.Mock).mockReturnValue({
            clouds: [{ id: 'c1', cid: 'c1', name: 'Lemon Cloud' }],
        });
        search.mockRejectedValue(new Error('bridge timeout'));

        const { result } = renderHook(() => useGlobalSearch('lemon'));
        act(() => jest.advanceTimersByTime(300));

        await waitFor(() => expect(result.current.isSearching).toBe(false));

        expect(result.current.results).toEqual({
            clouds: [{ id: 'c1', name: 'Lemon Cloud' }],
            places: [],
            channels: [],
            messages: [],
        });
        expect(logger.error).toHaveBeenCalled();
    });
});
