let mockFlag = true;
let mockAccount: string | null = null;

jest.mock('@chatic/runtime-react', () => {
    const { hiddenCloudAccess } = jest.requireActual<Record<string, unknown>>('@chatic/auth');
    return {
        runtime: {
            settings: { get: () => mockFlag },
            session: { hiddenCloudAccess },
        },
    };
});
jest.mock('../../../hooks/useCloudAccess', () => ({ signedInAccountId: () => mockAccount }));
jest.mock('../../../storage', () => ({
    deviceStore: { get: () => null, set: () => undefined, remove: () => undefined },
    persistStorageOver: () => ({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined }),
}));

import { useGuestCloudStore } from '../stores/useGuestCloudStore';
import { guardHiddenCloud } from './hiddenCloudGuard';

const savedToA = { cacheRead: async (id: string) => ({ id, linkedAccount: { state: 'account', uid: 'A' } }) };
const unsaved = { cacheRead: async (id: string) => ({ id }) };

describe('guardHiddenCloud', () => {
    beforeEach(() => {
        mockFlag = true;
        mockAccount = null;
        useGuestCloudStore.getState().setHiddenPrompt(null);
    });

    it('J2: a push into a cloud saved to an account asks to sign in when signed out', async () => {
        expect(await guardHiddenCloud('c2', '/channels/r1/room', savedToA)).toBe(false);
        expect(useGuestCloudStore.getState().hiddenPrompt).toEqual({
            cloudId: 'c2',
            path: '/channels/r1/room',
            access: 'signIn',
        });
    });

    it('F4 J1: under another account it refuses and keeps the cloud closed', async () => {
        mockAccount = 'B';
        expect(await guardHiddenCloud('c2', '/', savedToA)).toBe(false);
        expect(useGuestCloudStore.getState().hiddenPrompt?.access).toBe('otherAccount');
    });

    it('opens the cloud for its own account and for a cloud never saved', async () => {
        mockAccount = 'A';
        expect(await guardHiddenCloud('c2', '/', savedToA)).toBe(true);
        mockAccount = null;
        expect(await guardHiddenCloud('c1', '/', unsaved)).toBe(true);
        expect(useGuestCloudStore.getState().hiddenPrompt).toBeNull();
    });

    it('H1: lets every push through with the flag off', async () => {
        mockFlag = false;
        expect(await guardHiddenCloud('c2', '/', savedToA)).toBe(true);
    });
});
