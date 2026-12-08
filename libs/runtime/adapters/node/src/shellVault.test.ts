import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PLAIN_SESSION_IN_VAULT_KEY } from '@chatic/session';
import { MemoryStore } from '@chatic/storage-memory';

import { judgeShellVault, readShellVaultDeviceId, storageShellVault, vaultSessionPlain } from './shellVault';

const RELAY = 'chatic-relay-token';
const DEVICE = 'chatic-device-id';
const SELECTED = 'chatic-selected-cloud-id';
const moved = { [PLAIN_SESSION_IN_VAULT_KEY]: '1', [RELAY]: '{"id":"u1"}' };

describe('judgeShellVault', () => {
    it('takes a vault the page moved its session into', () => {
        expect(judgeShellVault({ status: 'available', values: moved })).toBeNull();
    });

    it('declines a vault it cannot read, one that was reset, one the page never moved, and one with no session', () => {
        expect(judgeShellVault({ status: 'unavailable', values: {} })).toBe('vault-unavailable');
        expect(judgeShellVault({ status: 'available', reset: true, values: moved })).toBe('vault-reset');
        expect(judgeShellVault({ status: 'available', values: { [RELAY]: '{"id":"u1"}' } })).toBe('not-moved');
        expect(judgeShellVault({ status: 'available', values: { [PLAIN_SESSION_IN_VAULT_KEY]: '1' } })).toBe(
            'no-session'
        );
    });
});

describe('vaultSessionPlain', () => {
    it('keeps the session keys in the vault and the rest in the plain file', () => {
        const vault = new MemoryStore();
        const rest = new MemoryStore();
        vault.set(DEVICE, 'd-page');
        const plain = vaultSessionPlain(vault, rest);
        expect(plain.get(DEVICE)).toBe('d-page');
        plain.set(SELECTED, 'c2');
        plain.set('chatic-mentions', 'm');
        expect(vault.get(SELECTED)).toBe('c2');
        expect(rest.get(SELECTED)).toBeNull();
        expect(rest.get('chatic-mentions')).toBe('m');
        expect(plain.keys().sort()).toEqual(['chatic-mentions', DEVICE, SELECTED].sort());
        plain.remove(SELECTED);
        expect(vault.get(SELECTED)).toBeNull();
        plain.clear();
        expect(vault.get(DEVICE)).toBeNull();
        expect(rest.keys()).toEqual([]);
    });
});

describe('storageShellVault', () => {
    it('hands the runtime the vault as its secret store and the page device id through its plain store', async () => {
        const vault = new MemoryStore();
        vault.set(DEVICE, 'd-page');
        const ports = await storageShellVault(vault, mkdtempSync(join(tmpdir(), 'shell-vault-'))).create({} as never);
        expect(ports.secret).toBe(vault);
        expect(ports.plain.get(DEVICE)).toBe('d-page');
        expect(readShellVaultDeviceId(vault)).toBe('d-page');
    });
});
