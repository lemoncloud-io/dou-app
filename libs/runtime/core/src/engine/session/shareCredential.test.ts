import { readShareCredential } from './shareCredential';

const mockStore = {
    selectedCloudId: 'c1' as string | null,
    selectedSiteId: 's1' as string | null,
    wss: 'wss://socket.example.com' as string | null,
    token: {
        identityToken: 'jwt',
        authId: 'a1',
        accountId: 'acc1',
        identityId: 'id1',
    } as Record<string, string> | null,
    uid: 'u1' as string | null,
};

jest.mock('@chatic/session', () => ({
    cloudStore: {
        getSelectedCloudId: () => mockStore.selectedCloudId,
        getSelectedSiteId: () => mockStore.selectedSiteId,
        getWss: () => mockStore.wss,
        getCloudTokenOf: () => (mockStore.token ? { Token: mockStore.token } : null),
    },
    getUidInCloud: () => mockStore.uid,
}));

const device = { userAgent: 'Dou/1.0', deviceId: 'dev-1' };

describe('readShareCredential', () => {
    beforeEach(() => {
        mockStore.selectedCloudId = 'c1';
        mockStore.selectedSiteId = 's1';
        mockStore.wss = 'wss://socket.example.com';
        mockStore.token = { identityToken: 'jwt', authId: 'a1', accountId: 'acc1', identityId: 'id1' };
        mockStore.uid = 'u1';
    });

    it('copies what the share extension needs to connect, sign and switch to the place', () => {
        expect(readShareCredential('c1', 's1', device)).toEqual({
            cid: 'c1',
            siteId: 's1',
            uid: 'u1',
            wss: 'wss://socket.example.com',
            token: 'jwt',
            authId: 'a1',
            accountId: 'acc1',
            identityId: 'id1',
            userAgent: 'Dou/1.0',
            deviceId: 'dev-1',
        });
    });

    it('gives nothing for a cloud or place the session is no longer on', () => {
        expect(readShareCredential('c2', 's1', device)).toBeNull();
        expect(readShareCredential('c1', 's2', device)).toBeNull();
    });

    it('gives nothing for the relay', () => {
        mockStore.selectedCloudId = 'default';
        expect(readShareCredential('default', 's1', device)).toBeNull();
    });

    it('gives nothing when any part is missing, so the extension falls back to the app', () => {
        mockStore.token = { identityToken: 'jwt', authId: 'a1', accountId: 'acc1' };
        expect(readShareCredential('c1', 's1', device)).toBeNull();
        mockStore.token = { identityToken: 'jwt', authId: 'a1', accountId: 'acc1', identityId: 'id1' };
        mockStore.wss = null;
        expect(readShareCredential('c1', 's1', device)).toBeNull();
        mockStore.wss = 'wss://socket.example.com';
        expect(readShareCredential('c1', 's1', { ...device, userAgent: '' })).toBeNull();
    });
});
