import { renderHook } from '@testing-library/react';

import { usePairingCloudName } from './usePairingCloudName';

let joined: { data?: { id: string; name?: string }[] } = {};
let invited: { id: string; name?: string }[] = [];

jest.mock('./useCloudName', () => ({
    useCloudName: () => (id?: string) => (id === '1000002' ? 'Lemon' : (id ?? '')),
}));
jest.mock('./useInvitedClouds', () => ({ useInvitedClouds: () => ({ invitedClouds: invited }) }));
jest.mock('./useCloudAccess', () => ({ useJoinedCloudList: () => joined }));

describe('usePairingCloudName', () => {
    beforeEach(() => {
        joined = {};
        invited = [];
    });

    it('names a joined cloud the catalog does not hold', () => {
        joined = { data: [{ id: '1000009', name: 'Lime' }] };

        expect(renderHook(() => usePairingCloudName()).result.current('1000009')).toBe('Lime');
    });

    it('names an invited cloud', () => {
        invited = [{ id: '1000010', name: 'Hiking' }];

        expect(renderHook(() => usePairingCloudName()).result.current('1000010')).toBe('Hiking');
    });

    it('falls back to the catalog name', () => {
        joined = { data: [{ id: '1000009' }] };

        expect(renderHook(() => usePairingCloudName()).result.current('1000002')).toBe('Lemon');
    });
});
