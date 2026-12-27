import { act, render } from '@testing-library/react';

import type { ShareDestination } from '../hooks/useShareDestinations';
import { ShareSnapshotRunner, SNAPSHOT_DEBOUNCE_MS } from './ShareSnapshotRunner';

const mockSave = jest.fn();
let mockSelection: { selectedCloudId: string | null; selectedSiteId: string | null } = {
    selectedCloudId: 'c1',
    selectedSiteId: 's1',
};
let mockDestinations: { destinations: ShareDestination[]; isLoading: boolean } = { destinations: [], isLoading: false };

jest.mock('@chatic/runtime-react', () => {
    const testing = require('@chatic/runtime-react/testing');
    return testing.fakeRuntimeModule({
        session: { useSessionSelection: () => mockSelection },
        get links() {
            return {
                ...testing.browserLinks(),
                kind: 'shell',
                shareIntake: { fetch: jest.fn(), release: jest.fn(), saveDestinations: mockSave },
            };
        },
    });
});
jest.mock('@chatic/logger', () => ({ logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn() } }));
jest.mock('../../../hooks', () => ({
    useActiveCloudPlaces: () => ({ places: [{ id: 's1', name: 'Home' }] }),
}));
jest.mock('../hooks/useShareDestinations', () => ({ useShareDestinations: () => mockDestinations }));

const room = (id: string, title: string, src?: string): ShareDestination =>
    ({
        id,
        cid: 'c1',
        kind: 'dm',
        title,
        avatar: src && { kind: 'inline', src },
        channel: {},
    }) as unknown as ShareDestination;

const settle = () => act(() => jest.advanceTimersByTime(SNAPSHOT_DEBOUNCE_MS));

beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(1_700_000_000_000);
    mockSave.mockReset().mockResolvedValue(undefined);
    mockSelection = { selectedCloudId: 'c1', selectedSiteId: 's1' };
    mockDestinations = { destinations: [room('r1', 'Mina', 'https://cdn.example.com/m.png')], isLoading: false };
});

afterEach(() => {
    jest.useRealTimers();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
});

describe('ShareSnapshotRunner', () => {
    it('writes the current place rooms once the list settles', () => {
        render(<ShareSnapshotRunner />);
        expect(mockSave).not.toHaveBeenCalled();

        settle();

        expect(mockSave).toHaveBeenCalledWith({
            version: 1,
            cid: 'c1',
            siteId: 's1',
            placeName: 'Home',
            savedAt: 1_700_000_000_000 + SNAPSHOT_DEBOUNCE_MS,
            rooms: [{ id: 'r1', cid: 'c1', kind: 'dm', title: 'Mina', avatarUrl: 'https://cdn.example.com/m.png' }],
        });
    });

    it('does not write the same list twice', () => {
        const { rerender } = render(<ShareSnapshotRunner />);
        settle();
        mockDestinations = { ...mockDestinations, destinations: [...mockDestinations.destinations] };
        rerender(<ShareSnapshotRunner />);
        settle();

        expect(mockSave).toHaveBeenCalledTimes(1);
    });

    it('writes nothing while the rooms are loading or no place is selected', () => {
        mockDestinations = { destinations: [], isLoading: true };
        const { rerender } = render(<ShareSnapshotRunner />);
        settle();
        mockDestinations = { destinations: [room('r1', 'Mina')], isLoading: false };
        mockSelection = { selectedCloudId: 'c1', selectedSiteId: null };
        rerender(<ShareSnapshotRunner />);
        settle();

        expect(mockSave).not.toHaveBeenCalled();
    });

    it('keeps an avatar only when it is an https address', () => {
        mockDestinations = { destinations: [room('r1', 'Mina', 'data:image/png;base64,AAAA')], isLoading: false };
        render(<ShareSnapshotRunner />);
        settle();

        expect(mockSave.mock.calls[0][0].rooms[0]).not.toHaveProperty('avatarUrl');
    });

    it('rewrites after a place switch and clears the list when it goes away', () => {
        const { rerender, unmount } = render(<ShareSnapshotRunner />);
        settle();
        mockSelection = { selectedCloudId: 'c1', selectedSiteId: 's2' };
        mockDestinations = { destinations: [room('r2', 'Team')], isLoading: false };
        rerender(<ShareSnapshotRunner />);
        settle();
        unmount();

        expect(mockSave.mock.calls.map(([snapshot]) => snapshot?.siteId ?? null)).toEqual(['s1', 's2', null]);
    });

    it('saves again with a fresh credential when the app goes to the background', () => {
        render(<ShareSnapshotRunner />);
        settle();
        const hide = (state: DocumentVisibilityState) => {
            Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
            act(() => {
                document.dispatchEvent(new Event('visibilitychange'));
            });
        };
        jest.advanceTimersByTime(60_000);
        hide('hidden');
        hide('visible');

        expect(mockSave).toHaveBeenCalledTimes(2);
        expect(mockSave.mock.calls[1][0].savedAt).toBe(1_700_000_000_000 + SNAPSHOT_DEBOUNCE_MS + 60_000);
    });

    it('does not save on going to the background before the list settled', () => {
        mockDestinations = { destinations: [], isLoading: true };
        render(<ShareSnapshotRunner />);
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        act(() => {
            document.dispatchEvent(new Event('visibilitychange'));
        });

        expect(mockSave).not.toHaveBeenCalled();
    });
    it('leaves out rooms of another cloud or with ids the shell refuses, and cuts long titles', () => {
        mockDestinations = {
            destinations: [
                room('r1', 'x'.repeat(250)),
                { ...room('r2', 'Other'), cid: 'c2' } as ShareDestination,
                room('i'.repeat(129), 'Long id'),
                room('r3', '   '),
            ],
            isLoading: false,
        };
        render(<ShareSnapshotRunner />);
        settle();

        const rooms = mockSave.mock.calls[0][0].rooms;
        expect(rooms.map((row: { id: string }) => row.id)).toEqual(['r1']);
        expect(rooms[0].title).toHaveLength(200);
    });
});
