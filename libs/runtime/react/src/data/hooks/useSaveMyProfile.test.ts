import { act, renderHook } from '@testing-library/react';

import { createSaveMyProfileHook } from './useSaveMyProfile';
import type { RuntimeGroups } from './runtimeGroups';

const setMyProfile = jest.fn();
let selectedSiteId: string | null = 'place-a';

const useSaveMyProfile = createSaveMyProfileHook(
    () =>
        ({
            data: { useRuntimeRepositories: () => ({ profile: { setMyProfile } }) },
            session: { useSessionSelection: () => ({ selectedSiteId }) },
        }) as unknown as RuntimeGroups
);

beforeEach(() => {
    jest.clearAllMocks();
    selectedSiteId = 'place-a';
    setMyProfile.mockResolvedValue({ id: 'place-b@me', nick: 'Raine' });
});

describe('useSaveMyProfile', () => {
    it('names the place selected at the time of the save, not the one the hook mounted on', async () => {
        const { result, rerender } = renderHook(() => useSaveMyProfile());

        selectedSiteId = 'place-b';
        rerender();
        let saved: unknown;
        await act(async () => {
            saved = await result.current.save({ nick: 'Raine' } as never);
        });

        expect(setMyProfile).toHaveBeenCalledWith({ nick: 'Raine' }, 'place-b');
        expect(saved).toEqual({ id: 'place-b@me', nick: 'Raine' });
    });

    it('reports saving while the write runs and rethrows a failed write', async () => {
        let fail: (error: Error) => void = () => undefined;
        setMyProfile.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)));
        const { result } = renderHook(() => useSaveMyProfile());

        let saving!: Promise<unknown>;
        act(() => {
            saving = result.current.save({ nick: 'Raine' } as never);
        });
        expect(result.current.isSaving).toBe(true);

        await act(async () => {
            fail(new Error('refused'));
            await expect(saving).rejects.toThrow('refused');
        });
        expect(result.current.isSaving).toBe(false);
    });

    it('empties the image fields when the image was removed, and leaves them out when it was not touched', async () => {
        const { result } = renderHook(() => useSaveMyProfile());

        await act(async () => void (await result.current.save({ nick: 'Raine' } as never, null)));
        expect(setMyProfile).toHaveBeenLastCalledWith({ nick: 'Raine', uploadId: '', thumbnail: '' }, 'place-a');

        await act(async () => void (await result.current.save({ nick: 'Rain' } as never)));
        expect(setMyProfile).toHaveBeenLastCalledWith({ nick: 'Rain' }, 'place-a');
    });
});
