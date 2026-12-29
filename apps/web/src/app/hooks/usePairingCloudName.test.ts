import { renderHook } from '@testing-library/react';

import { useKnownPairingCloudName, usePairingCloudName } from './usePairingCloudName';

let joined: { data?: { id: string; name?: string }[] } = {};
let invited: { id: string; name?: string }[] = [];
let mockPairedNames: Record<string, string> = {};

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: { usePairedCloudNames: () => mockPairedNames },
    })
);
jest.mock('./useCloudName', () => ({
    useKnownCloudName: () => (id?: string) => (id === '1000002' ? 'Lemon' : ''),
}));
jest.mock('./useInvitedClouds', () => ({ useInvitedClouds: () => ({ invitedClouds: invited }) }));
jest.mock('./useCloudAccess', () => ({ useJoinedCloudList: () => joined }));

describe('usePairingCloudName', () => {
    beforeEach(() => {
        joined = {};
        invited = [];
        mockPairedNames = {};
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
    it('names a cloud this device was paired into, below every other name', () => {
        mockPairedNames = { '1000002': 'Old lemon', '1000099': 'Paired' };

        const { result } = renderHook(() => usePairingCloudName());
        expect(result.current('1000099')).toBe('Paired');
        expect(result.current('1000002')).toBe('Lemon');
    });

    it('answers the id for a cloud nothing names, which the known name leaves empty', () => {
        expect(renderHook(() => usePairingCloudName()).result.current('1000099')).toBe('1000099');
        expect(renderHook(() => useKnownPairingCloudName()).result.current('1000099')).toBe('');
    });
});
