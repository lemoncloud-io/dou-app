import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { backupVaultOnce, clearingBackup, VAULT_BACKUP_FILE, VAULT_FILE } from './vaultBackup';

const userData = () => mkdtempSync(join(tmpdir(), 'vault-backup-'));

describe('backupVaultOnce', () => {
    it('copies the vault before the first engine takeover', async () => {
        const directory = userData();
        writeFileSync(join(directory, VAULT_FILE), 'sealed-v1');
        await expect(backupVaultOnce(directory)).resolves.toBe(true);
        expect(readFileSync(join(directory, VAULT_BACKUP_FILE), 'utf8')).toBe('sealed-v1');
    });

    it('never overwrites the first backup', async () => {
        const directory = userData();
        writeFileSync(join(directory, VAULT_FILE), 'sealed-v1');
        await backupVaultOnce(directory);
        writeFileSync(join(directory, VAULT_FILE), 'sealed-v2');
        await expect(backupVaultOnce(directory)).resolves.toBe(true);
        expect(readFileSync(join(directory, VAULT_BACKUP_FILE), 'utf8')).toBe('sealed-v1');
    });

    it('has nothing to keep when there is no vault', async () => {
        await expect(backupVaultOnce(userData())).resolves.toBe(true);
    });

    it('answers false when the copy fails, so the engine does not take over', async () => {
        const fs = {
            exists: async (path: string) => path.endsWith(VAULT_FILE),
            copyNew: async () => {
                throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
            },
        };
        await expect(backupVaultOnce('/data', fs)).resolves.toBe(false);
    });

    it('removes the backup when the vault is cleared, so a signed-out session is not kept on disk', async () => {
        const directory = userData();
        writeFileSync(join(directory, VAULT_FILE), 'sealed-v1');
        await backupVaultOnce(directory);
        const vault = clearingBackup({ get: jest.fn(), save: jest.fn(), clear: jest.fn(async () => true) }, directory);
        await expect(vault.clear()).resolves.toBe(true);
        expect(existsSync(join(directory, VAULT_BACKUP_FILE))).toBe(false);
    });

    it('keeps the backup when the clear was refused', async () => {
        const directory = userData();
        writeFileSync(join(directory, VAULT_FILE), 'sealed-v1');
        await backupVaultOnce(directory);
        const vault = clearingBackup({ get: jest.fn(), save: jest.fn(), clear: jest.fn(async () => false) }, directory);
        await expect(vault.clear()).resolves.toBe(false);
        expect(existsSync(join(directory, VAULT_BACKUP_FILE))).toBe(true);
    });
});
