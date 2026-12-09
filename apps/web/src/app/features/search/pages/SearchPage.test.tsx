import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { useGlobalSearch } from '../hooks/useGlobalSearch';
import { useSearchContext } from '../hooks/useSearchContext';
import { useRecentSearches } from '../hooks/useRecentSearches';
import { useSearchNavigate } from '../hooks/useSearchNavigate';
import { useMessageJumpStore } from '../../../stores/useMessageJumpStore';
import { useRoomSearchStore } from '../../../stores/useRoomSearchStore';
import { SearchPage } from './SearchPage';

const mockNavigate = jest.fn();

jest.mock('../hooks/useGlobalSearch', () => ({ useGlobalSearch: jest.fn() }));
jest.mock('@chatic/runtime-react', () => {
    const actual = jest.requireActual('@chatic/runtime-react');
    return {
        ...actual,
        runtime: { ...actual.runtime, session: { ...actual.runtime.session, useUidInCloud: () => 'u1' } },
    };
});
jest.mock('../hooks/useSearchContext', () => ({ useSearchContext: jest.fn() }));
jest.mock('../hooks/useRecentSearches', () => ({ useRecentSearches: jest.fn() }));
jest.mock('../hooks/useSearchNavigate', () => ({ useSearchNavigate: jest.fn() }));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => mockNavigate,
}));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: Record<string, unknown>) => (options ? `${key}|${JSON.stringify(options)}` : key),
        i18n: { language: 'ko' },
    }),
}));

const EMPTY_ROWS = { clouds: [], places: [], channels: [], chats: [] };

const setSearchState = (overrides: Record<string, unknown> = {}) =>
    (useGlobalSearch as jest.Mock).mockReturnValue({
        results: { clouds: [], places: [], channels: [], messages: [] },
        isSearching: false,
        hasResults: false,
        isQueryTooShort: false,
        ...overrides,
    });

const renderAt = (
    path: string,
    entries: (string | { pathname: string; search?: string; state?: unknown })[] = [path]
) =>
    render(
        <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
            <SearchPage />
        </MemoryRouter>
    );

beforeEach(() => {
    jest.clearAllMocks();
    setSearchState();
    (useSearchContext as jest.Mock).mockReturnValue(EMPTY_ROWS);
    (useRecentSearches as jest.Mock).mockReturnValue({
        recentSearches: [],
        addRecentSearch: jest.fn(),
        removeRecentSearch: jest.fn(),
        clearRecentSearches: jest.fn(),
    });
    (useSearchNavigate as jest.Mock).mockReturnValue({ goTo: jest.fn() });
});

describe('SearchPage', () => {
    it('restores the keyword from the URL so returning from a result shows that search again', () => {
        setSearchState({ hasResults: true });
        (useSearchContext as jest.Mock).mockReturnValue({
            ...EMPTY_ROWS,
            places: [{ cid: 'c1', placeId: 'p1', name: 'Lemon HQ' }],
        });

        renderAt('/search?q=lemon');

        expect(screen.getByDisplayValue('lemon')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Lemon HQ' })).toBeTruthy();
        expect(useGlobalSearch).toHaveBeenCalledWith('lemon', { channelId: undefined, cid: undefined });
    });

    it("shows a place's own photo, and the picture placeholder when it has none", () => {
        setSearchState({ hasResults: true });
        (useSearchContext as jest.Mock).mockReturnValue({
            ...EMPTY_ROWS,
            places: [
                { cid: 'c1', placeId: 'p1', name: 'Lemon HQ', thumbnail: 'data:image/png;base64,AAA' },
                { cid: 'c1', placeId: 'p2', name: 'No Photo' },
            ],
        });

        const { container } = renderAt('/search?q=lemon');

        expect(container.querySelectorAll('img')).toHaveLength(1);
        const rows = screen.getAllByRole('button').filter(node => node.textContent?.includes('No Photo'));
        expect(rows[0].querySelector('svg')).toBeTruthy();
    });

    it('names the searched cloud so a missing result does not read as missing data', () => {
        setSearchState({ activeCloudName: 'Lemon Cloud' });

        renderAt('/search?q=lemon');

        expect(screen.getByText('search.scopeNoticeNamed|{"cloud":"Lemon Cloud"}')).toBeTruthy();
    });

    it('falls back to a generic scope notice before the cloud name is known', () => {
        setSearchState({ activeCloudName: undefined });

        renderAt('/search?q=lemon');

        expect(screen.getByText('search.scopeNotice')).toBeTruthy();
    });

    it('shows recent searches when the URL carries no keyword', () => {
        (useRecentSearches as jest.Mock).mockReturnValue({
            recentSearches: ['lemon'],
            addRecentSearch: jest.fn(),
            removeRecentSearch: jest.fn(),
            clearRecentSearches: jest.fn(),
        });

        renderAt('/search');

        expect(useGlobalSearch).toHaveBeenCalledWith('', { channelId: undefined, cid: undefined });
        expect(screen.getByText('lemon')).toBeTruthy();
    });

    it('shows a loading state while scanning, not an empty page', () => {
        setSearchState({ isSearching: true, hasResults: false });

        renderAt('/search?q=lemon');

        expect(screen.getByRole('status')).toBeTruthy();
        expect(screen.queryByText('search.noResults')).toBeNull();
    });

    it('says there are no results only once the scan is done', () => {
        setSearchState({ isSearching: false, hasResults: false });

        renderAt('/search?q=lemon');

        expect(screen.getByText('search.noResults')).toBeTruthy();
        expect(screen.queryByRole('status')).toBeNull();
    });

    describe('opening a message result', () => {
        const chatRow = (overrides: Record<string, unknown> = {}) => ({
            cid: 'c1',
            sid: 's1',
            chatId: 'ch1:9',
            channelId: 'ch1',
            chatNo: 9,
            content: 'lemon tart',
            ...overrides,
        });

        const openResult = (row: ReturnType<typeof chatRow>) => {
            const goTo = jest.fn();
            (useSearchNavigate as jest.Mock).mockReturnValue({ goTo });
            setSearchState({ hasResults: true });
            (useSearchContext as jest.Mock).mockReturnValue({ ...EMPTY_ROWS, chats: [row] });
            renderAt('/search?q=lemon');
            fireEvent.click(screen.getByText('tart', { exact: false }));
            return goTo;
        };

        it('jumps to a top-level message in its room', () => {
            const goTo = openResult(chatRow());

            expect(goTo).toHaveBeenCalledWith('/channels/ch1/room?chatNo=9', { cid: 'c1', sid: 's1' });
        });

        it('opens a reply straight on its thread, with no room under it, so back returns to search', () => {
            const goTo = openResult(chatRow({ parentId: '3' }));

            expect(goTo).toHaveBeenCalledTimes(1);
            expect(goTo).toHaveBeenCalledWith('/channels/ch1/thread/3?chatNo=9', { cid: 'c1', sid: 's1' });
        });

        it('opens an unsent reply on its thread without a jump', () => {
            const goTo = openResult(chatRow({ chatNo: 0, parentId: 'ch1:3' }));

            expect(goTo).toHaveBeenCalledWith('/channels/ch1/thread/3', { cid: 'c1', sid: 's1' });
        });
    });

    describe('searching one room', () => {
        const roomEntry = { pathname: '/channels/ch1/room' };
        const searchEntry = (state?: unknown) => ({
            pathname: '/search',
            search: '?channel=ch1&cid=c1&q=lemon',
            state,
        });
        const chatRow = (overrides: Record<string, unknown> = {}) => ({
            cid: 'c1',
            sid: 's1',
            chatId: 'ch1:9',
            channelId: 'ch1',
            chatNo: 9,
            content: 'lemon tart',
            ...overrides,
        });
        const showRows = (rows: ReturnType<typeof chatRow>[]) => {
            setSearchState({ hasResults: true });
            (useSearchContext as jest.Mock).mockReturnValue({ ...EMPTY_ROWS, chats: rows });
        };

        beforeEach(() => {
            useMessageJumpStore.setState({ target: null });
            useRoomSearchStore.setState({ lastQueryByRoom: {} });
        });

        it('scans only that room and names it', () => {
            renderAt('', [roomEntry, searchEntry({ roomName: 'Dev room' })]);

            expect(useGlobalSearch).toHaveBeenCalledWith('lemon', { channelId: 'ch1', cid: 'c1' });
            expect(screen.getByText('search.roomScope|{"room":"Dev room"}')).toBeTruthy();
            expect(screen.getByText('search.roomScopeHint')).toBeTruthy();
            expect(screen.queryByText('search.scopeNotice')).toBeNull();
        });

        it('remembers the keyword typed for that room so reopening shows the same results', () => {
            renderAt('', [roomEntry, searchEntry()]);

            fireEvent.change(screen.getByDisplayValue('lemon'), { target: { value: 'deploy' } });

            expect(useRoomSearchStore.getState().lastQueryByRoom).toEqual({ 'c1/u1/ch1': 'deploy' });
        });

        it('keeps naming the room after the keyword changes', () => {
            renderAt('', [roomEntry, searchEntry({ roomName: 'Dev room' })]);

            fireEvent.change(screen.getByDisplayValue('lemon'), { target: { value: 'deploy' } });

            expect(screen.getByText('search.roomScope|{"room":"Dev room"}')).toBeTruthy();
        });

        it('stops remembering once widened to every chat', () => {
            renderAt('', [roomEntry, searchEntry()]);

            fireEvent.click(screen.getByRole('button', { name: 'search.searchEverywhere' }));
            fireEvent.change(screen.getByDisplayValue('lemon'), { target: { value: 'deploy' } });

            expect(useRoomSearchStore.getState().lastQueryByRoom).toEqual({});
        });

        it('widens to every chat with the same keyword', () => {
            renderAt('', [roomEntry, searchEntry()]);

            fireEvent.click(screen.getByRole('button', { name: 'search.searchEverywhere' }));

            expect(useGlobalSearch).toHaveBeenLastCalledWith('lemon', { channelId: undefined, cid: undefined });
            expect(screen.getByDisplayValue('lemon')).toBeTruthy();
        });

        it('goes back to the room it came from and asks it to jump, instead of stacking a second room', () => {
            showRows([chatRow()]);
            renderAt('', [roomEntry, searchEntry()]);

            fireEvent.click(screen.getByText('tart', { exact: false }));

            expect(useMessageJumpStore.getState().target).toMatchObject({ channelId: 'ch1', chatNo: 9 });
            expect(mockNavigate).toHaveBeenCalledWith(-1);
        });

        it('replaces the search with the thread for a reply, so back lands on the room', () => {
            showRows([chatRow({ parentId: '3' })]);
            renderAt('', [roomEntry, searchEntry()]);

            expect(screen.getByText('search.threadReply')).toBeTruthy();
            fireEvent.click(screen.getByText('tart', { exact: false }));

            expect(mockNavigate).toHaveBeenCalledWith('/channels/ch1/thread/3?chatNo=9', {
                replace: true,
                transition: true,
            });
            expect(useMessageJumpStore.getState().target).toBeNull();
        });

        it('opens the room in place when the search was the first page, with nothing to go back to', () => {
            showRows([chatRow()]);
            renderAt('/search?channel=ch1&q=lemon');

            fireEvent.click(screen.getByText('tart', { exact: false }));

            expect(mockNavigate).toHaveBeenCalledWith('/channels/ch1/room?chatNo=9', { replace: true });
            expect(mockNavigate).not.toHaveBeenCalledWith(-1);
        });
    });
});
