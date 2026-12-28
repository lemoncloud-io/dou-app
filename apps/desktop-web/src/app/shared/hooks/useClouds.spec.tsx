import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHook } from '@testing-library/react';

import { RELAY_CLOUD_ID } from '@chatic/runtime-react';

let catalogClouds: Array<Record<string, unknown>> = [];
let cachedClouds: Array<Record<string, unknown>> = [];
let joinedClouds: Record<string, { id: string; name?: string; ownerUid?: string }> = {};
let signedInUid: string | null = 'me';
let activeCloudId = '';
let catalogFailed = false;
let pairedCloudIds: string[] = [];
const refetchClouds = vi.fn();

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        data: {
            getAcceptorId: () => signedInUid,
            isAcceptedBy: (cloud: { acceptedBy?: string[] }, id: string | null) =>
                !!id && !!cloud.acceptedBy?.includes(id),
            useRuntimeRepositories: () => ({
                cloud: {
                    observeList: (callback: (result: { list: unknown[] } | null) => void) => {
                        callback({ list: cachedClouds });
                        return () => undefined;
                    },
                },
            }),
        },
        session: {
            useGlobalSession: () => ({ cloud: { cloudId: activeCloudId } }),
            usePairedCloudIds: () => pairedCloudIds,
            mergeJoinedClouds: (await vi.importActual<Record<string, unknown>>('@chatic/auth')).mergeJoinedClouds,
        },
    })
);

vi.mock('./useCloudCatalog', () => ({
    useCloudSessionCatalog: () => ({
        clouds: catalogClouds,
        isFetchingClouds: false,
        isCloudsError: catalogFailed,
        refetchClouds,
    }),
}));

vi.mock('../stores', () => ({
    useJoinedCloudsStore: (selector: (state: { joinedClouds: typeof joinedClouds }) => unknown) =>
        selector({ joinedClouds }),
}));

import i18n from '../../../i18n';
import { useServerJoinedCloudsStore } from '../stores/useServerJoinedCloudsStore';
import { canCreateChannel, canCreatePlace, useClouds, type RailCloud } from './useClouds';

describe('canCreatePlace', () => {
    const clouds: RailCloud[] = [
        { id: 'default', name: 'Home', status: 'active', kind: 'home' },
        { id: 'mine', name: 'Studio', status: 'active', kind: 'owned' },
        { id: 'lapsed', name: 'Archive', status: 'expired', kind: 'owned' },
        { id: 'blocked', name: 'Old', status: 'suspended', kind: 'owned' },
        { id: 'joined', name: 'Friends', status: 'active', kind: 'invited' },
    ];

    const allowed = { isGuest: false, isCloudActive: true, canManage: true };

    it('offers a new place inside a cloud the account owns and can open', () => {
        expect(canCreatePlace(clouds, 'mine', allowed)).toBe(true);
    });

    it.each(['default', 'joined', 'lapsed', 'blocked', 'unknown', null])('does not offer one in %s', activeCloudId => {
        expect(canCreatePlace(clouds, activeCloudId, allowed)).toBe(false);
    });

    it('does not offer one to a guest account', () => {
        expect(canCreatePlace(clouds, 'mine', { ...allowed, isGuest: true })).toBe(false);
    });

    it('does not offer one to an account that does not manage places', () => {
        expect(canCreatePlace(clouds, 'mine', { ...allowed, canManage: false })).toBe(false);
    });

    it('does not offer one while the session is not active in a cloud', () => {
        expect(canCreatePlace(clouds, 'mine', { ...allowed, isCloudActive: false })).toBe(false);
    });
});

describe('canCreateChannel', () => {
    const clouds: RailCloud[] = [
        { id: RELAY_CLOUD_ID, name: 'Home', status: 'active', kind: 'home' },
        { id: 'mine', name: 'Studio', status: 'active', kind: 'owned' },
        { id: 'joined', name: 'Friends', status: 'active', kind: 'invited' },
    ];

    it('offers a new channel in a cloud the catalog lists as mine', () => {
        expect(canCreateChannel(clouds, 'mine', false)).toBe(true);
    });

    it('does not offer one in a cloud joined by invite', () => {
        expect(canCreateChannel(clouds, 'joined', false)).toBe(false);
    });

    it('offers one to the owner whose own cloud is drawn as invited while the catalog is missing', () => {
        expect(canCreateChannel(clouds, 'joined', true)).toBe(true);
    });

    it.each([RELAY_CLOUD_ID, null])('does not offer one in %s, whatever the role there', activeCloudId => {
        expect(canCreateChannel(clouds, activeCloudId, true)).toBe(false);
    });
});

describe('useClouds', () => {
    beforeEach(() => {
        catalogClouds = [];
        cachedClouds = [];
        joinedClouds = {};
        activeCloudId = '';
        catalogFailed = false;
        signedInUid = 'me';
        pairedCloudIds = [];
        useServerJoinedCloudsStore.getState().clear();
    });

    it('G4 E7: signed out, hides a cloud saved to an account and keeps one joined without sign-in', () => {
        cachedClouds = [
            { id: 'local', name: 'Local', cloudType: 'invited', acceptedBy: ['me'] },
            {
                id: 'saved',
                name: 'Saved',
                cloudType: 'invited',
                acceptedBy: ['me'],
                linkedAccount: { state: 'account', uid: 'acct' },
            },
        ];
        useServerJoinedCloudsStore.getState().setList(null, []);

        const { result } = renderHook(() => useClouds());

        const ids = result.current.clouds.map(c => c.id);
        expect(ids).toContain('local');
        expect(ids).not.toContain('saved');
        expect(result.current.clouds.find(c => c.id === 'local')).toMatchObject({ deviceOnly: true });
    });

    it('G3 K7: tags a cloud opened by QR as the only one open, never as joined without sign-in', () => {
        cachedClouds = [{ id: 'qr', name: 'QR', cloudType: 'invited', acceptedBy: ['me'] }];
        pairedCloudIds = ['qr'];
        useServerJoinedCloudsStore.getState().setList(null, []);

        const { result } = renderHook(() => useClouds());

        expect(result.current.clouds.find(c => c.id === 'qr')).toMatchObject({ qrOpened: true, deviceOnly: false });
    });

    it('reports a failed catalog read and hands over the retry', () => {
        catalogFailed = true;

        const { result } = renderHook(() => useClouds());

        expect(result.current.isCloudsError).toBe(true);
        expect(result.current.refetchClouds).toBe(refetchClouds);
    });

    it('shows an invited cloud held only in the local cache', () => {
        cachedClouds = [{ id: '1000001', cid: '1000001', name: '넹미', cloudType: 'invited', acceptedBy: ['me'] }];

        const { result } = renderHook(() => useClouds());

        expect(result.current.clouds.map(c => c.id)).toEqual(['default', '1000001']);
        expect(result.current.clouds[1]).toMatchObject({ name: '넹미', kind: 'invited' });
    });

    it('names an owned tile from the cloud cache when it holds a newer name than the catalog', () => {
        catalogClouds = [{ id: '1000004', name: 'Old name', status: 'active' }];
        cachedClouds = [{ id: '1000004', cid: '1000004', name: 'New name', cloudType: 'owner' }];

        const { result } = renderHook(() => useClouds());

        expect(result.current.clouds[1]).toMatchObject({ id: '1000004', name: 'New name', kind: 'owned' });
    });

    it('keeps the catalog name of an owned tile when the cache row has none', () => {
        catalogClouds = [{ id: '1000004', name: 'Catalog name', status: 'active' }];
        cachedClouds = [{ id: '1000004', cid: '1000004', cloudType: 'owner' }];

        const { result } = renderHook(() => useClouds());

        expect(result.current.clouds[1]).toMatchObject({ name: 'Catalog name', kind: 'owned' });
    });

    it('falls back to the catalog name when the cached name is an empty string', () => {
        catalogClouds = [{ id: '1000004', name: 'Catalog name', status: 'active' }];
        cachedClouds = [{ id: '1000004', cid: '1000004', name: '', cloudType: 'owner' }];

        const { result } = renderHook(() => useClouds());

        expect(result.current.clouds[1]).toMatchObject({ name: 'Catalog name', kind: 'owned' });
    });

    it('does not rename another cloud with the cached name of a different one', () => {
        catalogClouds = [
            { id: 'a', name: 'A', status: 'active' },
            { id: 'b', name: 'B', status: 'active' },
        ];
        cachedClouds = [{ id: 'b', cid: 'b', name: 'B renamed', cloudType: 'owner' }];

        const { result } = renderHook(() => useClouds());

        expect(result.current.clouds.map(c => c.name)).toEqual([expect.any(String), 'A', 'B renamed']);
    });

    it('keeps the owned entry when the same cloud is also cached as invited', () => {
        catalogClouds = [{ id: '1000004', name: 'Owned', status: 'active' }];
        cachedClouds = [{ id: '1000004', cid: '1000004', cloudType: 'invited', acceptedBy: ['me'] }];

        const { result } = renderHook(() => useClouds());

        expect(result.current.clouds.map(c => c.kind)).toEqual(['home', 'owned']);
    });

    it('reports the owned clouds also cached as invited, and no other', () => {
        catalogClouds = [
            { id: '1000004', name: 'Owned and invited', status: 'active' },
            { id: '1000005', name: 'Owned only', status: 'active' },
        ];
        cachedClouds = [
            { id: '1000004', cid: '1000004', cloudType: 'invited', acceptedBy: ['me'] },
            { id: '1000006', cid: '1000006', cloudType: 'invited', acceptedBy: ['me'] },
            { id: '1000005', cid: '1000005', name: 'Renamed' },
        ];

        const { result } = renderHook(() => useClouds());

        expect(result.current.ownedAlsoInvitedIds).toEqual(['1000004']);
    });

    it('names a cached invited cloud from the joined-clouds store', () => {
        cachedClouds = [{ id: '1000001', cid: '1000001', cloudType: 'invited', acceptedBy: ['me'] }];
        joinedClouds = { '1000001': { id: '1000001', name: '넹미', ownerUid: 'me' } };

        const { result } = renderHook(() => useClouds());

        expect(result.current.clouds.map(c => c.id)).toEqual(['default', '1000001']);
        expect(result.current.clouds[1].name).toBe('넹미');
    });

    it('gives the cloud the session is inside a tile even when no source lists it', () => {
        activeCloudId = '1000001';

        const { result } = renderHook(() => useClouds());

        expect(result.current.clouds.map(c => c.id)).toEqual(['default', '1000001']);
        expect(result.current.activeCloudId).toBe('1000001');
    });

    describe('another account on the same device', () => {
        it("does not show an invited cloud another account's session cached", () => {
            signedInUid = 'account-b';
            cachedClouds = [
                { id: '1000002', cid: '1000002', name: 'Baboo', cloudType: 'invited', acceptedBy: ['account-a'] },
            ];

            const { result } = renderHook(() => useClouds());

            expect(result.current.clouds.map(c => c.id)).toEqual(['default']);
        });

        it('does not show an invited row nobody is recorded for', () => {
            cachedClouds = [{ id: '1000002', cid: '1000002', name: 'Baboo', cloudType: 'invited' }];

            const { result } = renderHook(() => useClouds());

            expect(result.current.clouds.map(c => c.id)).toEqual(['default']);
        });

        it("does not show a cloud joined by another account's invite", () => {
            signedInUid = 'account-c';
            joinedClouds = { '1000004': { id: '1000004', name: 'test-lemon2', ownerUid: 'account-b' } };

            const { result } = renderHook(() => useClouds());

            expect(result.current.clouds.map(c => c.id)).toEqual(['default']);
        });

        it("does not name an owned tile from another account's invited row", () => {
            signedInUid = 'account-b';
            catalogClouds = [{ id: '1000004', name: 'Catalog name', status: 'active' }];
            cachedClouds = [
                { id: '1000004', cid: '1000004', name: 'Stale', cloudType: 'invited', acceptedBy: ['account-a'] },
            ];

            const { result } = renderHook(() => useClouds());

            expect(result.current.clouds[1]).toMatchObject({ name: 'Catalog name', kind: 'owned' });
        });

        it('shows the cloud again when the account that joined it signs back in', () => {
            signedInUid = 'account-a';
            cachedClouds = [
                { id: '1000002', cid: '1000002', name: 'Baboo', cloudType: 'invited', acceptedBy: ['account-a'] },
            ];
            joinedClouds = { '1000003': { id: '1000003', name: 'Fresh', ownerUid: 'account-a' } };

            const { result } = renderHook(() => useClouds());

            expect(result.current.clouds.map(c => c.id)).toEqual(['default', '1000002', '1000003']);
        });
    });

    it('names the Home tile in the UI language', async () => {
        await i18n.changeLanguage('ko');
        const { result } = renderHook(() => useClouds());
        expect(result.current.clouds[0]).toMatchObject({ id: 'default', name: '홈', kind: 'home' });
        await i18n.changeLanguage('en');
    });
});

describe('useClouds with the account joined list', () => {
    beforeEach(() => {
        catalogClouds = [{ id: 'mine', name: 'Studio', status: 'active' }];
        cachedClouds = [];
        joinedClouds = {};
        activeCloudId = '';
        catalogFailed = false;
        signedInUid = 'me';
        useServerJoinedCloudsStore.getState().clear();
    });

    it('H1 H4: leaves the rail unchanged while no joined list was read', () => {
        cachedClouds = [{ id: 'local', name: 'Local', cloudType: 'invited', acceptedBy: ['me'] }];

        const { result } = renderHook(() => useClouds());

        expect(result.current.clouds.find(c => c.id === 'local')?.deviceOnly).toBeUndefined();
    });

    it('G4 E1 E2: adds joined clouds from the account and marks ones held only on this device', () => {
        cachedClouds = [{ id: 'local', name: 'Local', cloudType: 'invited', acceptedBy: ['me'] }];
        useServerJoinedCloudsStore.getState().setList('acct', [
            { id: 'remote', name: 'Remote' },
            { id: 'mine', name: 'Studio', isOwner: true },
        ]);

        const { result } = renderHook(() => useClouds());

        expect(result.current.clouds.map(c => c.id)).toEqual(['default', 'mine', 'local', 'remote']);
        expect(result.current.clouds.find(c => c.id === 'remote')).toMatchObject({ kind: 'invited' });
        expect(result.current.clouds.find(c => c.id === 'remote')?.deviceOnly).toBeUndefined();
        expect(result.current.clouds.find(c => c.id === 'local')).toMatchObject({ deviceOnly: true });
        expect(result.current.clouds.find(c => c.id === 'mine')).toMatchObject({ kind: 'owned' });
    });

    it('G4 E8: hides a device cloud already saved to another account', () => {
        cachedClouds = [
            {
                id: 'theirs',
                name: 'Theirs',
                cloudType: 'invited',
                acceptedBy: ['me'],
                linkedAccount: { state: 'account', uid: 'someone' },
            },
        ];
        useServerJoinedCloudsStore.getState().setList('acct', []);

        const { result } = renderHook(() => useClouds());

        expect(result.current.clouds.map(c => c.id)).toEqual(['default', 'mine']);
    });
});
