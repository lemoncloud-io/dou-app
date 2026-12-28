import { renderHook } from '@testing-library/react';

import { runtime } from '@chatic/runtime-react';

import { useSetMyPlaceProfile } from './useSetMyPlaceProfile';

const isMutatingMock = jest.fn();

jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ isMutating: isMutatingMock }) }));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: {
            useRuntimeRepositories: jest.fn(),
        },
        session: {
            useSessionSelection: jest.fn(),
            SWITCH_SITE_MUTATION_KEY: ['session', 'switch-site'],
        },
        avatar: { selectedCloudAvatar: async (change?: unknown) => (change ? { uploadId: '7' } : undefined) },
    })
);

const setMyProfileMock = jest.fn();

beforeEach(() => {
    jest.clearAllMocks();
    isMutatingMock.mockReturnValue(0);
    (runtime.data.useRuntimeRepositories as jest.Mock).mockReturnValue({
        profile: { setMyProfile: setMyProfileMock },
    });
    (runtime.session.useSessionSelection as jest.Mock).mockReturnValue({ selectedSiteId: 'active-site' });
});

describe('useSetMyPlaceProfile', () => {
    it('sid 없이 부르면 선택된 플레이스를 실어 저장한다', async () => {
        const { result } = renderHook(() => useSetMyPlaceProfile());

        await result.current({ nick: '레인', avatar: { file: new File(['x'], 'a.jpg'), dataUrl: 'data:x' } });

        expect(setMyProfileMock).toHaveBeenCalledWith({ nick: '레인', uploadId: '7' }, 'active-site');
    });

    it('ignores a site id passed by a caller and still writes to the active place', async () => {
        const { result } = renderHook(() => useSetMyPlaceProfile());

        await (result.current as (value: { nick: string }, siteId: string) => Promise<void>)(
            { nick: 'Raine' },
            'other-site'
        );

        expect(setMyProfileMock).toHaveBeenCalledWith({ nick: 'Raine' }, 'active-site');
    });

    it('refuses to write while a place switch is in flight', async () => {
        isMutatingMock.mockReturnValue(1);
        const { result } = renderHook(() => useSetMyPlaceProfile());

        await expect(result.current({ nick: 'Raine' })).rejects.toThrow(/switch is in flight/);

        expect(isMutatingMock).toHaveBeenCalledWith({ mutationKey: ['session', 'switch-site'] });
        expect(setMyProfileMock).not.toHaveBeenCalled();
    });

    it('refuses to write when no place is active', async () => {
        (runtime.session.useSessionSelection as jest.Mock).mockReturnValue({ selectedSiteId: null });
        const { result } = renderHook(() => useSetMyPlaceProfile());

        await expect(result.current({ nick: 'Raine' })).rejects.toThrow(/no active place/);

        expect(setMyProfileMock).not.toHaveBeenCalled();
    });
});
