import { isSessionPlainStore } from '@chatic/runtime-web';
import { TolerantStore } from '@chatic/storage-compose';
import { MemoryStore } from '@chatic/storage-memory';

import { LATE_VAULT_MARK, readStorageEnvironment, resolveStorageStores } from './resolveStorageStores';

import type { NativeSecureStore } from '@chatic/storage-vault-bridge';

const mockIsNative = jest.fn();
const mockShellKeeps = jest.fn();
const mockCapabilities = jest.fn((): unknown => ({ kind: 'absent' }));
jest.mock('@chatic/bridge-client', () => ({
    hostProfile: () => ({ bridge: mockIsNative() ? 'react-native-webview' : null, capabilities: mockCapabilities() }),
    shellKeepsStorageMedium: (medium: string) => mockShellKeeps(medium),
    webClient: {},
    BridgeStorageChannel: jest.fn(),
}));

const fakeVault = { name: 'vault' } as unknown as NativeSecureStore;
const vaultFactory = jest.fn(() => fakeVault);

describe('resolveStorageStores', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
        vaultFactory.mockClear();
    });

    it('puts the secrets in the vault and the plain state in localStorage inside a shell that keeps one', () => {
        const stores = resolveStorageStores(
            { inShell: true, shellKeepsVault: true, lateVaultConfirmed: false },
            vaultFactory
        );
        expect(stores.vault).toBe(fakeVault);
        expect(stores.secret).toBe(fakeVault);
        stores.plain.set('k', 'v');
        expect(localStorage.getItem('k')).toBe('v');
    });

    it('keeps both session ports in localStorage in a shell from before the vault', () => {
        const stores = resolveStorageStores(
            { inShell: true, shellKeepsVault: false, lateVaultConfirmed: false },
            vaultFactory
        );
        expect(vaultFactory).not.toHaveBeenCalled();
        expect(stores.vault).toBeNull();
        expect(stores.secret).toBe(stores.plain);
        stores.secret.set('k', 'v');
        expect(localStorage.getItem('k')).toBe('v');
    });

    it('takes the vault when an earlier load of this tab confirmed it late', () => {
        const stores = resolveStorageStores(
            { inShell: true, shellKeepsVault: false, lateVaultConfirmed: true },
            vaultFactory
        );
        expect(stores.vault).toBe(fakeVault);
    });

    it('keeps plain state in the tab when a vault flag is set outside a shell', () => {
        const stores = resolveStorageStores(
            { inShell: false, shellKeepsVault: true, lateVaultConfirmed: false },
            vaultFactory
        );
        expect(stores.secret).toBe(fakeVault);
        stores.plain.set('p', '1');
        expect(sessionStorage.getItem('p')).toBe('1');
        expect(localStorage.length).toBe(0);
    });

    it('keeps the session in sessionStorage in a plain browser tab', () => {
        const stores = resolveStorageStores(
            { inShell: false, shellKeepsVault: false, lateVaultConfirmed: false },
            vaultFactory
        );
        expect(stores.vault).toBeNull();
        stores.secret.set('s', '1');
        stores.plain.set('p', '1');
        expect(sessionStorage.getItem('s')).toBe('1');
        expect(sessionStorage.getItem('p')).toBe('1');
        expect(localStorage.length).toBe(0);
    });

    it('keeps device state in localStorage and tab state in sessionStorage in every environment, tolerantly', () => {
        for (const inShell of [true, false]) {
            localStorage.clear();
            sessionStorage.clear();
            const stores = resolveStorageStores({ inShell, shellKeepsVault: false, lateVaultConfirmed: false });
            expect(stores.device).toBeInstanceOf(TolerantStore);
            expect(stores.tab).toBeInstanceOf(TolerantStore);
            stores.device.set('d', '1');
            stores.tab.set('t', '1');
            expect(localStorage.getItem('d')).toBe('1');
            expect(sessionStorage.getItem('t')).toBe('1');
        }
    });
});

describe('readStorageEnvironment', () => {
    beforeEach(() => sessionStorage.clear());

    it('reads the shell, the injected vault flag and the late-vault mark', () => {
        mockIsNative.mockReturnValue(true);
        mockShellKeeps.mockReturnValue(false);
        sessionStorage.setItem(LATE_VAULT_MARK, '1');
        expect(readStorageEnvironment()).toEqual({
            inShell: true,
            shellKeepsVault: false,
            lateVaultConfirmed: true,
            shellKeepsSessionInVault: false,
        });
        expect(mockShellKeeps).toHaveBeenCalledWith('nativeSecure');
    });

    it('reads that the shell keeps the session in the vault only from a declared sessionVault capability', () => {
        mockIsNative.mockReturnValue(true);
        mockShellKeeps.mockReturnValue(true);
        mockCapabilities.mockReturnValue({
            kind: 'declared',
            version: 1,
            values: { checkout: [], sessionVault: true },
        });
        expect(readStorageEnvironment().shellKeepsSessionInVault).toBe(true);
        mockCapabilities.mockReturnValue({ kind: 'declared', version: 1, values: { checkout: [] } });
        expect(readStorageEnvironment().shellKeepsSessionInVault).toBe(false);
        mockCapabilities.mockReturnValue({ kind: 'absent' });
    });
});

describe('resolveStorageStores with the session kept in the vault', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
    });

    it('keeps the plain session keys in the vault when the shell says it keeps the session there', () => {
        const vault = new MemoryStore();
        const stores = resolveStorageStores(
            { inShell: true, shellKeepsVault: true, lateVaultConfirmed: false, shellKeepsSessionInVault: true },
            () => vault as unknown as NativeSecureStore
        );
        expect(isSessionPlainStore(stores.plain)).toBe(true);
        stores.plain.set('chatic-selected-cloud-id', 'c1');
        expect(localStorage.getItem('chatic-selected-cloud-id')).toBe('c1');
        expect(vault.get('chatic-selected-cloud-id')).toBeNull();
    });

    it('keeps every plain key out of the vault when the shell does not say so', () => {
        const vault = new MemoryStore();
        const stores = resolveStorageStores(
            { inShell: true, shellKeepsVault: true, lateVaultConfirmed: false },
            () => vault as unknown as NativeSecureStore
        );
        expect(isSessionPlainStore(stores.plain)).toBe(false);
    });
});
