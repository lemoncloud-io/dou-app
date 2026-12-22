import encHex from 'crypto-js/enc-hex';
import sha256 from 'crypto-js/sha256';

export const PUSH_AVATAR_DIR = 'push-avatars';
export const PUSH_AVATAR_MAX_TOTAL_BYTES = 20 * 1024 * 1024;
export const PUSH_AVATAR_MAX_FILE_BYTES = 1_048_576;
export const PUSH_AVATAR_TRIM_DELAY_MS = 2_000;

export interface PushAvatarFileEntry {
    path: string;
    size: number;
    mtimeMs: number;
    isDirectory: boolean;
}

export interface PushAvatarFs {
    root: () => Promise<string | null>;
    exists: (path: string) => Promise<boolean>;
    mkdir: (path: string) => Promise<void>;
    readBase64: (path: string) => Promise<string>;
    writeBase64: (path: string, base64: string) => Promise<void>;
    unlink: (path: string) => Promise<void>;
    readDir: (path: string) => Promise<PushAvatarFileEntry[]>;
}

export interface PushAvatarProfile {
    sid?: string;
    userId?: string;
    thumbnail?: string;
}

export interface PushAvatarScope {
    cid?: string;
    uid?: string;
}

const hash = (value: string): string => sha256(value).toString(encHex);

const DATA_URL = /^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/]+={0,2})$/i;

export const imageBase64Of = (thumbnail: string | undefined): string | null => {
    const match = DATA_URL.exec((thumbnail ?? '').trim());
    if (!match) return null;
    const base64 = match[1];
    return Math.floor((base64.length * 3) / 4) <= PUSH_AVATAR_MAX_FILE_BYTES ? base64 : null;
};

export const pushAvatarAccountDir = (root: string, uid: string): string => `${root}/${PUSH_AVATAR_DIR}/${hash(uid)}`;

export const pushAvatarCloudDir = (root: string, uid: string, cid: string): string =>
    `${pushAvatarAccountDir(root, uid)}/${hash(cid)}`;

export const pushAvatarFile = (root: string, uid: string, cid: string, sid: string, userId: string): string =>
    `${pushAvatarCloudDir(root, uid, cid)}/${hash(`${sid}\n${userId}`)}`;

export interface PushAvatarStoreOptions {
    onError?: (operation: string, error: unknown) => void;
    schedule?: (run: () => void, ms: number) => void;
    maxTotalBytes?: number;
}

export class PushAvatarStore {
    private queue: Promise<void> = Promise.resolve();
    private trimScheduled = false;
    private readonly maxTotalBytes: number;

    constructor(
        private readonly fs: PushAvatarFs,
        private readonly options: PushAvatarStoreOptions = {}
    ) {
        this.maxTotalBytes = options.maxTotalBytes ?? PUSH_AVATAR_MAX_TOTAL_BYTES;
    }

    public put(cid: string, uid: string, profiles: PushAvatarProfile[]): Promise<void> {
        return this.run('put', async root => {
            let wrote = false;
            for (const profile of profiles) {
                if (!profile.sid || !profile.userId) continue;
                const file = pushAvatarFile(root, uid, cid, profile.sid, profile.userId);
                const base64 = imageBase64Of(profile.thumbnail);
                if (!base64) {
                    await this.unlinkIfExists(file);
                    continue;
                }
                if ((await this.fs.exists(file)) && (await this.fs.readBase64(file)) === base64) continue;
                await this.fs.mkdir(pushAvatarCloudDir(root, uid, cid));
                await this.fs.writeBase64(file, base64);
                wrote = true;
            }
            if (wrote) this.scheduleTrim();
        });
    }

    public remove(cid: string, uid: string, profiles: PushAvatarProfile[]): Promise<void> {
        return this.run('remove', async root => {
            for (const profile of profiles) {
                if (!profile.sid || !profile.userId) continue;
                await this.unlinkIfExists(pushAvatarFile(root, uid, cid, profile.sid, profile.userId));
            }
        });
    }

    public clear(scope: PushAvatarScope = {}): Promise<void> {
        return this.run('clear', async root => {
            const { cid, uid } = scope;
            if (uid && cid) {
                await this.unlinkIfExists(pushAvatarCloudDir(root, uid, cid));
            } else if (uid) {
                await this.unlinkIfExists(pushAvatarAccountDir(root, uid));
            } else if (cid) {
                const accounts = await this.listDir(`${root}/${PUSH_AVATAR_DIR}`);
                for (const account of accounts.filter(entry => entry.isDirectory)) {
                    await this.unlinkIfExists(`${account.path}/${hash(cid)}`);
                }
            } else {
                await this.unlinkIfExists(`${root}/${PUSH_AVATAR_DIR}`);
            }
        });
    }

    public trim(): Promise<void> {
        return this.run('trim', async root => {
            const files = await this.listFiles(`${root}/${PUSH_AVATAR_DIR}`);
            let total = files.reduce((sum, file) => sum + file.size, 0);
            if (total <= this.maxTotalBytes) return;
            const oldestFirst = [...files].sort((a, b) => a.mtimeMs - b.mtimeMs);
            for (const file of oldestFirst) {
                if (total <= this.maxTotalBytes) break;
                await this.unlinkIfExists(file.path);
                total -= file.size;
            }
        });
    }

    public idle(): Promise<void> {
        return this.queue;
    }

    private scheduleTrim(): void {
        if (this.trimScheduled) return;
        this.trimScheduled = true;
        const schedule = this.options.schedule ?? ((run, ms) => setTimeout(run, ms));
        schedule(() => {
            this.trimScheduled = false;
            void this.trim();
        }, PUSH_AVATAR_TRIM_DELAY_MS);
    }

    private run(operation: string, task: (root: string) => Promise<void>): Promise<void> {
        const next = this.queue.then(async () => {
            try {
                const root = await this.fs.root();
                if (root) await task(root);
            } catch (error) {
                this.options.onError?.(operation, error);
            }
        });
        this.queue = next;
        return next;
    }

    private async unlinkIfExists(path: string): Promise<void> {
        if (await this.fs.exists(path)) await this.fs.unlink(path);
    }

    private async listDir(path: string): Promise<PushAvatarFileEntry[]> {
        return (await this.fs.exists(path)) ? this.fs.readDir(path) : [];
    }

    private async listFiles(path: string): Promise<PushAvatarFileEntry[]> {
        const files: PushAvatarFileEntry[] = [];
        for (const entry of await this.listDir(path)) {
            if (entry.isDirectory) files.push(...(await this.listFiles(entry.path)));
            else files.push(entry);
        }
        return files;
    }
}
