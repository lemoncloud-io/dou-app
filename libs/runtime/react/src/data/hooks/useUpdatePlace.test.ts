import { act, renderHook } from '@testing-library/react';

import type { DomainPlace } from '@chatic/data-model';

import { useRuntimeRepositories } from './useRuntimeRepositories';
import { useUpdatePlace } from './useUpdatePlace';

const mockAvatar = jest.fn();
jest.mock('@chatic/runtime/api/avatar', () => ({ selectedCloudAvatar: (change: unknown) => mockAvatar(change) }));
jest.mock('./useRuntimeRepositories', () => ({ useRuntimeRepositories: jest.fn() }));

const place = { updatePlace: jest.fn() };
const saved = { id: 'place-1', cid: 'mine', name: 'Design' } as DomainPlace;

const deferred = <T>() => {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
};

beforeEach(() => {
    jest.mocked(useRuntimeRepositories).mockReturnValue({ place } as never);
    place.updatePlace.mockReset();
    mockAvatar.mockReset().mockResolvedValue({});
});

describe('useUpdatePlace', () => {
    it('sends only the fields given and resolves with the saved place', async () => {
        place.updatePlace.mockResolvedValue(saved);
        const { result } = renderHook(() => useUpdatePlace());

        let returned: DomainPlace | undefined;
        await act(async () => {
            returned = await result.current.updatePlace({ id: 'place-1', name: 'Design' });
        });

        expect(place.updatePlace).toHaveBeenCalledWith({ id: 'place-1', name: 'Design' });
        expect(returned).toBe(saved);
    });

    it('is pending while the save is in flight and settles after it', async () => {
        const save = deferred<DomainPlace>();
        place.updatePlace.mockReturnValue(save.promise);
        const { result } = renderHook(() => useUpdatePlace());
        expect(result.current.isPending).toBe(false);

        let running!: Promise<DomainPlace>;
        act(() => {
            running = result.current.updatePlace({ id: 'place-1', desc: 'Crits' });
        });
        expect(result.current.isPending).toBe(true);

        await act(async () => {
            save.resolve(saved);
            await running;
        });
        expect(result.current.isPending).toBe(false);
    });

    it('rethrows a failed save and stops pending', async () => {
        const failure = new Error('save refused');
        place.updatePlace.mockRejectedValue(failure);
        const { result } = renderHook(() => useUpdatePlace());

        await act(async () => {
            await expect(result.current.updatePlace({ id: 'place-1', thumbnail: '' })).rejects.toBe(failure);
        });

        expect(result.current.isPending).toBe(false);
    });

    it('saves the fields its image turned into, and saves nothing when the upload fails', async () => {
        place.updatePlace.mockResolvedValue(saved);
        const avatar = { file: { name: 'a.jpg', type: 'image/jpeg', size: 1 }, dataUrl: 'data:a' };
        const { result } = renderHook(() => useUpdatePlace());

        mockAvatar.mockResolvedValue({ uploadId: '9' });
        await act(async () => void (await result.current.updatePlace({ id: 'place-1', avatar })));
        expect(mockAvatar).toHaveBeenCalledWith(avatar);
        expect(place.updatePlace).toHaveBeenCalledWith({ id: 'place-1', uploadId: '9' });

        place.updatePlace.mockClear();
        mockAvatar.mockRejectedValue(new Error('upload failed'));
        await act(async () => {
            await expect(result.current.updatePlace({ id: 'place-1', avatar })).rejects.toThrow('upload failed');
        });
        expect(place.updatePlace).not.toHaveBeenCalled();
    });
});
