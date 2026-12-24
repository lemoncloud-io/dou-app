import type { UploadedAvatar } from '@chatic/data-model';

export interface AvatarBlob {
    readonly type: string;
    readonly size: number;
}

export interface AvatarImageAnswer {
    readonly ok: boolean;
    readonly status: number;
    readonly headers: { get(name: string): string | null };
    blob(): Promise<AvatarBlob>;
}

export interface AvatarImageCache {
    peek(key: string): string | undefined;
    retain(key: string): void;
    release(key: string): void;
    subscribe(listener: () => void): () => void;
    lookup(key: string): Promise<string | null>;
    put(key: string, variant: 'avatar', blob: AvatarBlob): Promise<string>;
    invalidate(key: string): void;
}

export interface AvatarImagesDeps {
    cache: AvatarImageCache;
    read(cid: string, uploadId: string): Promise<string | undefined>;
    fetch(url: string): Promise<AvatarImageAnswer>;
    isOnline(): boolean;
    now?: () => number;
}

const REQUESTS_PER_SERVER = 4;
const REFUSED_FOR_MS = 10 * 60 * 1000;
const DIRECT_FOR_MS = 60 * 60 * 1000;

const keyOf = (cid: string, uploadId: string) => `${cid}/${uploadId}/avatar`;

const isRefusal = (error: unknown): boolean => {
    const { errorCode, code } = (error ?? {}) as { errorCode?: unknown; code?: unknown };
    if (errorCode === 403 || errorCode === 404 || code === 'RUNTIME_NOT_AVAILABLE') return true;
    return /^\s*40[34]\b/.test(error instanceof Error ? error.message : String(error ?? ''));
};

interface Lane {
    running: number;
    waiting: (() => void)[];
}

export class AvatarImages {
    private readonly holders = new Map<string, number>();
    private readonly loading = new Map<string, Promise<string | null>>();
    private readonly lanes = new Map<string, Lane>();
    private readonly refusedUntil = new Map<string, number>();
    private readonly direct = new Map<string, { url: string; until: number }>();
    private readonly now: () => number;

    constructor(private readonly deps: AvatarImagesDeps) {
        this.now = deps.now ?? Date.now;
    }

    subscribe(listener: () => void): () => void {
        return this.deps.cache.subscribe(listener);
    }

    peek({ cid, uploadId }: UploadedAvatar): string | undefined {
        const key = keyOf(cid, uploadId);
        const kept = this.deps.cache.peek(key);
        if (kept) return kept;
        const direct = this.direct.get(key);
        return direct && this.now() < direct.until ? direct.url : undefined;
    }

    hold({ cid, uploadId }: UploadedAvatar): () => void {
        const key = keyOf(cid, uploadId);
        this.holders.set(key, (this.holders.get(key) ?? 0) + 1);
        this.deps.cache.retain(key);
        let isHeld = true;
        return () => {
            if (!isHeld) return;
            isHeld = false;
            const left = (this.holders.get(key) ?? 1) - 1;
            if (left > 0) this.holders.set(key, left);
            else this.holders.delete(key);
            this.deps.cache.release(key);
        };
    }

    load(avatar: UploadedAvatar, { canRead }: { canRead: boolean }): Promise<string | null> {
        const shown = this.peek(avatar);
        if (shown) return Promise.resolve(shown);
        const key = keyOf(avatar.cid, avatar.uploadId);
        const running = this.loading.get(`${key}?${canRead}`);
        if (running) return running;
        const loading = this.resolve(key, avatar, canRead)
            .catch(() => null)
            .finally(() => this.loading.delete(`${key}?${canRead}`));
        this.loading.set(`${key}?${canRead}`, loading);
        return loading;
    }

    async put(cid: string, uploadId: string, file: AvatarBlob): Promise<void> {
        await this.deps.cache.put(keyOf(cid, uploadId), 'avatar', file);
    }

    reject({ cid, uploadId }: UploadedAvatar): void {
        const key = keyOf(cid, uploadId);
        this.refuse(key);
        this.direct.delete(key);
        this.deps.cache.invalidate(key);
    }

    private async resolve(key: string, avatar: UploadedAvatar, canRead: boolean): Promise<string | null> {
        const kept = await this.deps.cache.lookup(key);
        if (kept) return kept;
        if (!canRead || this.isRefused(key)) return null;
        return this.inLane(avatar.cid, async () => {
            if (!this.holders.has(key)) return null;
            return this.download(key, avatar);
        });
    }

    private async download(key: string, { cid, uploadId }: UploadedAvatar): Promise<string | null> {
        for (let attempt = 0; attempt < 2; attempt++) {
            const url = await this.readAddress(key, cid, uploadId);
            if (!url) return null;
            let answer: AvatarImageAnswer;
            try {
                answer = await this.deps.fetch(url);
            } catch {
                if (!this.deps.isOnline()) return null;
                this.direct.set(key, { url, until: this.now() + DIRECT_FOR_MS });
                return url;
            }
            if (answer.status === 403) continue;
            if (answer.status >= 500) return null;
            if (!answer.ok || !answer.headers.get('content-type')?.startsWith('image/')) break;
            return this.deps.cache.put(key, 'avatar', await answer.blob());
        }
        this.refuse(key);
        return null;
    }

    private async readAddress(key: string, cid: string, uploadId: string): Promise<string | undefined> {
        try {
            const url = await this.deps.read(cid, uploadId);
            if (!url) this.refuse(key);
            return url;
        } catch (error) {
            if (isRefusal(error)) this.refuse(key);
            return undefined;
        }
    }

    private refuse(key: string): void {
        this.refusedUntil.set(key, this.now() + REFUSED_FOR_MS);
    }

    private isRefused(key: string): boolean {
        return this.now() < (this.refusedUntil.get(key) ?? 0);
    }

    private async inLane<T>(cid: string, work: () => Promise<T>): Promise<T> {
        const lane = this.lanes.get(cid) ?? { running: 0, waiting: [] };
        this.lanes.set(cid, lane);
        if (lane.running >= REQUESTS_PER_SERVER) await new Promise<void>(resolve => lane.waiting.push(resolve));
        else lane.running++;
        try {
            return await work();
        } finally {
            const next = lane.waiting.shift();
            if (next) next();
            else lane.running--;
        }
    }
}
