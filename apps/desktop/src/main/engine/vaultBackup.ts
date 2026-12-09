import { SECURE_STORAGE_FILE } from '@chatic/storage-safe-storage';
import type { ISecureStorage } from '@chatic/storage-safe-storage';
import { access, copyFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';

export const VAULT_FILE = SECURE_STORAGE_FILE;
export const VAULT_BACKUP_FILE = 'secrets.engine-backup.bin';

export interface BackupFs {
    exists(path: string): Promise<boolean>;
    copyNew(from: string, to: string): Promise<void>;
}

const nodeBackupFs: BackupFs = {
    exists: path =>
        access(path).then(
            () => true,
            () => false
        ),
    copyNew: async (from, to) => {
        const partial = `${to}.partial`;
        try {
            await copyFile(from, partial);
            await rename(partial, to);
        } catch (error) {
            await rm(partial, { force: true });
            throw error;
        }
    },
};

export const backupVaultOnce = async (directory: string, fs: BackupFs = nodeBackupFs): Promise<boolean> => {
    const backup = join(directory, VAULT_BACKUP_FILE);
    if (await fs.exists(backup)) return true;
    const vault = join(directory, VAULT_FILE);
    if (!(await fs.exists(vault))) return true;
    try {
        await fs.copyNew(vault, backup);
        return true;
    } catch {
        return false;
    }
};

export const removeVaultBackup = (directory: string): Promise<void> =>
    rm(join(directory, VAULT_BACKUP_FILE), { force: true }).catch(() => undefined);

export interface ClearableVault {
    get: ISecureStorage['get'];
    save: ISecureStorage['save'];
    clear: ISecureStorage['clear'];
}

export const clearingBackup = (vault: ClearableVault, directory: string): ClearableVault => ({
    get: () => vault.get(),
    save: (set, remove) => vault.save(set, remove),
    clear: async () => {
        const cleared = await vault.clear();
        if (cleared) await removeVaultBackup(directory);
        return cleared;
    },
});
