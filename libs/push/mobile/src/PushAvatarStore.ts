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
    readText: (path: string) => Promise<string>;
    writeText: (path: string, text: string) => Promise<void>;
    move: (from: string, to: string) => Promise<void>;
    unlink: (path: string) => Promise<void>;
    readDir: (path: string) => Promise<PushAvatarFileEntry[]>;
    size: (path: string) => Promise<number | null>;
}

export interface PushAvatarFillRoom {
    bytes: number;
}

export interface PushAvatarProfile {
    sid?: string;
    userId?: string;
    thumbnail?: string;
    uploadId?: string | null;
}

export interface PushAvatarWanted {
    file: string;
    cid: string;
    uid: string;
    uploadId: string;
    evicts: boolean;
}

export interface PushAvatarScope {
    cid?: string;
    uid?: string;
}

const hash = (value: string): string => sha256(value).toString(encHex);

const DATA_URL = /^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/]+={0,2})$/i;

const decodedLength = (base64: string): number =>
    Math.floor((base64.length * 3) / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);

export const imageBase64Of = (thumbnail: string | undefined): string | null => {
    const match = DATA_URL.exec((thumbnail ?? '').trim());
    if (!match) return null;
    const base64 = match[1];
    return decodedLength(base64) <= PUSH_AVATAR_MAX_FILE_BYTES ? base64 : null;
};

export const pushAvatarAccountDir = (root: string, uid: string): string => `${root}/${PUSH_AVATAR_DIR}/${hash(uid)}`;

export const pushAvatarCloudDir = (root: string, uid: string, cid: string): string =>
    `${pushAvatarAccountDir(root, uid)}/${hash(cid)}`;

export const pushAvatarFile = (root: string, uid: string, cid: string, sid: string, userId: string): string =>
    `${pushAvatarCloudDir(root, uid, cid)}/${hash(`${sid}\n${userId}`)}`;

const UPLOAD_MARK = '.upload';
const PARTIAL = '.part';

const uploadMarkOf = (file: string): string => `${file}${UPLOAD_MARK}`;

export interface PushAvatarStoreOptions {
    keepsThumbnails?: boolean;
    onWanted?: () => void;
    onError?: (operation: string, error: unknown) => void;
    schedule?: (run: () => void, ms: number) => void;
    maxTotalBytes?: number;
}

export class PushAvatarStore {
    private queue: Promise<void> = Promise.resolve();
    private trimScheduled = false;
    private readonly maxTotalBytes: number;
    private readonly pending = new Map<string, PushAvatarWanted>();
    private room: PushAvatarFillRoom = { bytes: 0 };
    private clears = 0;

    constructor(
        private readonly fs: PushAvatarFs,
        private readonly options: PushAvatarStoreOptions = {}
    ) {
        this.maxTotalBytes = options.maxTotalBytes ?? PUSH_AVATAR_MAX_TOTAL_BYTES;
    }

    public put(cid: string, uid: string, profiles: PushAvatarProfile[]): Promise<void> {
        const { clears } = this;
        return this.run('put', async root => {
            let wrote = false;
            for (const profile of profiles) {
                if (clears !== this.clears) return;
                if (!profile.sid || !profile.userId) continue;
                const file = pushAvatarFile(root, uid, cid, profile.sid, profile.userId);
                if (await this.settleUpload(file, cid, uid, profile.uploadId, true)) continue;
                const base64 = this.thumbnailOf(profile);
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
            this.announceWanted();
        });
    }

    public wanted(): PushAvatarWanted[] {
        const hasRoom = this.room.bytes >= PUSH_AVATAR_MAX_FILE_BYTES;
        return [...this.pending.values()].filter(item => item.evicts || hasRoom);
    }

    public async putUpload(wanted: PushAvatarWanted, base64: string): Promise<boolean> {
        const { clears } = this;
        let settled = true;
        await this.run('upload', async root => {
            const { file, cid, uid, uploadId } = wanted;
            if (clears !== this.clears || this.pending.get(file)?.uploadId !== uploadId) return;
            settled = false;
            const bytes = decodedLength(base64);
            const partial = `${file}${PARTIAL}`;
            await this.fs.mkdir(pushAvatarCloudDir(root, uid, cid));
            await this.fs.writeBase64(partial, base64);
            await this.unlinkIfExists(file);
            await this.fs.move(partial, file);
            await this.fs.writeText(uploadMarkOf(file), uploadId);
            this.pending.delete(file);
            settled = true;
            this.room.bytes -= bytes;
            this.scheduleTrim();
        });
        return settled;
    }

    public remove(cid: string, uid: string, profiles: PushAvatarProfile[]): Promise<void> {
        return this.run('remove', async root => {
            for (const profile of profiles) {
                if (!profile.sid || !profile.userId) continue;
                const file = pushAvatarFile(root, uid, cid, profile.sid, profile.userId);
                this.pending.delete(file);
                await this.unlinkCopy(file);
            }
        });
    }

    public clear(scope: PushAvatarScope = {}): Promise<void> {
        if (!scope.cid && !scope.uid) this.clears++;
        return this.run('clear', async root => {
            const { cid, uid } = scope;
            this.forget(item => (!cid || item.cid === cid) && (!uid || item.uid === uid));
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

    public dropAccountsExcept(uids: ReadonlySet<string>): Promise<void> {
        return this.run('drop', async root => {
            this.forget(item => !uids.has(item.uid));
            const kept = new Set([...uids].map(uid => pushAvatarAccountDir(root, uid)));
            for (const account of await this.listDir(`${root}/${PUSH_AVATAR_DIR}`)) {
                if (!kept.has(account.path)) await this.unlinkIfExists(account.path);
            }
        });
    }

    public fillRoom(): Promise<PushAvatarFillRoom> {
        const room: PushAvatarFillRoom = { bytes: 0 };
        return this.run('room', async root => {
            const files = await this.listFiles(`${root}/${PUSH_AVATAR_DIR}`);
            room.bytes = this.maxTotalBytes - files.reduce((sum, file) => sum + file.size, 0);
            this.room = room;
        }).then(() => room);
    }

    public fill(cid: string, uid: string, profiles: PushAvatarProfile[], room: PushAvatarFillRoom): Promise<void> {
        const { clears } = this;
        return this.run('fill', async root => {
            for (const profile of profiles) {
                if (clears !== this.clears) return;
                if (!profile.sid || !profile.userId) continue;
                const file = pushAvatarFile(root, uid, cid, profile.sid, profile.userId);
                if (await this.settleUpload(file, cid, uid, profile.uploadId, false)) continue;
                const base64 = this.thumbnailOf(profile);
                if (!base64) continue;
                const bytes = decodedLength(base64);
                const current = await this.fs.size(file);
                if (current === bytes) continue;
                if (bytes - (current ?? 0) > room.bytes) continue;
                await this.fs.mkdir(pushAvatarCloudDir(root, uid, cid));
                await this.fs.writeBase64(file, base64);
                room.bytes -= bytes - (current ?? 0);
            }
        });
    }

    public trim(): Promise<void> {
        return this.run('trim', async root => {
            const files = await this.listFiles(`${root}/${PUSH_AVATAR_DIR}`);
            let total = files.reduce((sum, file) => sum + file.size, 0);
            if (total <= this.maxTotalBytes) return;
            const oldestFirst = files
                .filter(file => !file.path.endsWith(UPLOAD_MARK))
                .sort((a, b) => a.mtimeMs - b.mtimeMs);
            for (const file of oldestFirst) {
                if (total <= this.maxTotalBytes) break;
                await this.unlinkCopy(file.path);
                total -= file.size;
            }
        });
    }

    public idle(): Promise<void> {
        return this.queue;
    }

    private thumbnailOf(profile: PushAvatarProfile): string | null {
        return this.options.keepsThumbnails === false ? null : imageBase64Of(profile.thumbnail);
    }

    private async settleUpload(
        file: string,
        cid: string,
        uid: string,
        uploadId: string | null | undefined,
        evicts: boolean
    ): Promise<boolean> {
        const mark = uploadMarkOf(file);
        const held = (await this.fs.exists(mark)) ? await this.fs.readText(mark) : null;
        if (uploadId && held === uploadId && (await this.fs.exists(file))) {
            this.pending.delete(file);
            return true;
        }
        if (held !== null) await this.unlinkCopy(file);
        if (!uploadId) {
            this.pending.delete(file);
            return false;
        }
        const asked = this.pending.get(file);
        this.pending.set(file, {
            file,
            cid,
            uid,
            uploadId,
            evicts: evicts || (asked?.uploadId === uploadId && asked.evicts),
        });
        return false;
    }

    private announceWanted(): void {
        if (this.pending.size > 0) this.options.onWanted?.();
    }

    private forget(matches: (item: PushAvatarWanted) => boolean): void {
        for (const item of [...this.pending.values()]) if (matches(item)) this.pending.delete(item.file);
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

    private async unlinkCopy(file: string): Promise<void> {
        await this.unlinkIfExists(file);
        await this.unlinkIfExists(uploadMarkOf(file));
        await this.unlinkIfExists(`${file}${PARTIAL}`);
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
