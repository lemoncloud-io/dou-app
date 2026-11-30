import { act, renderHook } from '@testing-library/react';

import { createStartDmHook, type UseStartDmOptions } from './useStartDm';
import type { RuntimeGroups } from './runtimeGroups';

const logError = jest.fn();
const logWarn = jest.fn();
jest.mock('@chatic/bridges', () => ({
    logger: {
        error: (...args: unknown[]) => logError(...args),
        warn: (...args: unknown[]) => logWarn(...args),
    },
}));

const startDmRequest = jest.fn();
const getSelfChannel = jest.fn();
let cloudId: string | null = 'cloud-a';
let placeId: string | null = 'p1';
let live = { cloudId: 'cloud-a' as string | null, placeId: 'p1' as string | null };
let settleSwitches: () => Promise<void> = async () => undefined;

const useStartDm = createStartDmHook(
    () =>
        ({
            data: {
                useRuntimeRepositories: () => ({ channel: { startDm: startDmRequest, getSelfChannel } }),
                useSwitchGuard: () => ({ switchesSettled: () => settleSwitches(), liveSelection: () => live }),
            },
            session: {
                useGlobalSession: () => ({ cloud: { cloudId } }),
                useSessionSelection: () => ({ selectedSiteId: placeId }),
            },
        }) as unknown as RuntimeGroups
);

const setup = (options: UseStartDmOptions = {}) => renderHook(() => useStartDm(options));

beforeEach(() => {
    jest.clearAllMocks();
    cloudId = 'cloud-a';
    placeId = 'p1';
    live = { cloudId: 'cloud-a', placeId: 'p1' };
    settleSwitches = async () => undefined;
    startDmRequest.mockResolvedValue({ id: 'room-1', sid: 'p1' });
    getSelfChannel.mockResolvedValue({ id: 'self-1', sid: 'p1' });
});

describe('useStartDm — availability', () => {
    it('is unavailable on the relay cloud or with no cloud', () => {
        cloudId = 'default';
        expect(setup().result.current.isAvailable).toBe(false);
        cloudId = null;
        expect(setup().result.current.isAvailable).toBe(false);
    });

    it('asks for a place only when the app says so', () => {
        placeId = null;

        expect(setup({ requirePlace: true }).result.current.isAvailable).toBe(false);
        expect(setup().result.current.isAvailable).toBe(true);
    });

    it('opens the self chat only with a place, whatever requirePlace says', () => {
        placeId = null;
        expect(setup().result.current.canOpenSelf).toBe(false);
        placeId = 'p1';
        expect(setup().result.current.canOpenSelf).toBe(true);
    });

    it('starts nothing when unavailable or with no peer', async () => {
        placeId = null;
        const { result } = setup({ requirePlace: true });

        await act(async () => {
            await expect(result.current.startDm('peer')).resolves.toBeNull();
        });
        const open = setup();
        await act(async () => {
            await expect(open.result.current.startDm('')).resolves.toBeNull();
        });
        expect(startDmRequest).not.toHaveBeenCalled();
    });
});

describe('useStartDm — opening', () => {
    it('hands the room to onOpen with where it was started and how to navigate', async () => {
        const onOpen = jest.fn();
        const { result } = setup({ onOpen });

        let room: unknown;
        await act(async () => {
            room = await result.current.startDm('peer', { replace: true });
        });

        expect(startDmRequest).toHaveBeenCalledWith({ peerId: 'peer' });
        expect(room).toEqual({ id: 'room-1', sid: 'p1' });
        expect(onOpen).toHaveBeenCalledWith({
            kind: 'dm',
            room: { id: 'room-1', sid: 'p1' },
            cloudId: 'cloud-a',
            replace: true,
            isMounted: true,
        });
        expect(result.current.isStarting).toBe(false);
    });

    it('opens the self chat of the selected place without waiting for switches', async () => {
        const onOpen = jest.fn();
        settleSwitches = () => new Promise(() => undefined);
        const { result } = setup({ onOpen });

        await act(async () => {
            await result.current.openSelf();
        });

        expect(getSelfChannel).toHaveBeenCalledWith(undefined, 'p1');
        expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ kind: 'self', replace: false }));
    });

    it('drops the start when a switch moved the place while it waited', async () => {
        const onOpen = jest.fn();
        settleSwitches = async () => {
            live = { cloudId: 'cloud-a', placeId: 'p2' };
        };
        const { result } = setup({ onOpen });

        await act(async () => {
            await expect(result.current.startDm('peer')).resolves.toBeNull();
        });

        expect(startDmRequest).not.toHaveBeenCalled();
        expect(onOpen).not.toHaveBeenCalled();
    });

    it('drops the room when the cloud changed while the request ran', async () => {
        const onOpen = jest.fn();
        startDmRequest.mockImplementation(async () => {
            live = { cloudId: 'cloud-b', placeId: 'p1' };
            return { id: 'room-1', sid: 'p1' };
        });
        const { result } = setup({ onOpen });

        await act(async () => {
            await expect(result.current.startDm('peer')).resolves.toBeNull();
        });
        expect(onOpen).not.toHaveBeenCalled();
    });

    it('warns when the room lands in another place than it was asked from', async () => {
        startDmRequest.mockResolvedValue({ id: 'room-1', sid: 'p9' });
        const { result } = setup();

        await act(async () => {
            await result.current.startDm('peer');
        });

        expect(logWarn).toHaveBeenCalledWith('CHANNEL', expect.stringContaining('another place'), {
            startedAt: 'p1',
            roomPlaceId: 'p9',
        });
    });

    it('runs one start at a time', async () => {
        let finish: (room: unknown) => void = () => undefined;
        startDmRequest.mockReturnValueOnce(new Promise(resolve => (finish = resolve)));
        const { result } = setup();

        let first!: Promise<unknown>;
        await act(async () => {
            first = result.current.startDm('peer');
        });
        await act(async () => {
            await expect(result.current.startDm('peer')).resolves.toBeNull();
        });
        await act(async () => {
            finish({ id: 'room-1', sid: 'p1' });
            await first;
        });

        expect(startDmRequest).toHaveBeenCalledTimes(1);
    });

    it('tells onOpen the caller has unmounted, so the app can skip navigation', async () => {
        const onOpen = jest.fn();
        let finish: (room: unknown) => void = () => undefined;
        startDmRequest.mockReturnValueOnce(new Promise(resolve => (finish = resolve)));
        const { result, unmount } = setup({ onOpen });

        let started!: Promise<unknown>;
        await act(async () => {
            started = result.current.startDm('peer');
        });
        unmount();
        await act(async () => {
            finish({ id: 'room-1', sid: 'p1' });
            await started;
        });

        expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ isMounted: false }));
    });
});

describe('useStartDm — failure', () => {
    it.each([
        ['a refused request', () => startDmRequest.mockRejectedValue(new Error('refused'))],
        ['a room with no id', () => startDmRequest.mockResolvedValue({})],
    ])('logs and hands %s to onError', async (_label, arrange) => {
        arrange();
        const onError = jest.fn();
        const { result } = setup({ onError });

        await act(async () => {
            await expect(result.current.startDm('peer')).resolves.toBeNull();
        });

        expect(onError).toHaveBeenCalledWith(expect.any(Error), 'dm');
        expect(logError).toHaveBeenCalledWith('CHANNEL', '[useStartDm] start failed', {
            kind: 'dm',
            cloudId: 'cloud-a',
            error: expect.any(Error),
        });
        expect(result.current.isStarting).toBe(false);
    });
});
