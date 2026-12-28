import type { PushAvatarStore, PushAvatarWanted } from './PushAvatarStore';

export const PUSH_AVATAR_REQUESTS = 2;
export const PUSH_AVATAR_REFUSED_FOR_MS = 10 * 60 * 1000;

export interface PushAvatarDownload {
    status: number;
    base64: string | null;
}

export interface PushAvatarUploadsDeps {
    store: Pick<PushAvatarStore, 'wanted' | 'putUpload'>;
    canRead: (cid: string, uid: string) => boolean;
    read: (cid: string, uploadId: string) => Promise<string | undefined>;
    download: (address: string) => Promise<PushAvatarDownload>;
    isForeground: () => boolean;
    now?: () => number;
}

const isRefusal = (error: unknown): boolean => {
    const errorCode = (error as { errorCode?: unknown } | null)?.errorCode;
    if (errorCode === 403 || errorCode === 404) return true;
    return /^\s*40[34]\b/.test(error instanceof Error ? error.message : String(error ?? ''));
};

const keyOf = ({ cid, uid, uploadId }: PushAvatarWanted): string => `${uid}\n${cid}\n${uploadId}`;

type Outcome = 'kept' | 'refused' | 'left';

export class PushAvatarUploads {
    private readonly running = new Map<string, Promise<void>>();
    private readonly refusedUntil = new Map<string, number>();
    private readonly failed = new Set<string>();
    private readonly now: () => number;

    constructor(private readonly deps: PushAvatarUploadsDeps) {
        this.now = deps.now ?? Date.now;
    }

    public pump(): void {
        if (this.running.size >= PUSH_AVATAR_REQUESTS || !this.deps.isForeground()) return;
        const readable = new Map<string, boolean>();
        for (const item of this.deps.store.wanted()) {
            if (this.running.size >= PUSH_AVATAR_REQUESTS) return;
            const key = keyOf(item);
            if (this.running.has(item.file) || this.failed.has(key) || this.isRefused(key)) continue;
            const server = `${item.uid}\n${item.cid}`;
            if (!readable.has(server)) readable.set(server, this.deps.canRead(item.cid, item.uid));
            if (readable.get(server)) this.start(item, key);
        }
    }

    public retry(): void {
        this.failed.clear();
        this.pump();
    }

    public async idle(): Promise<void> {
        while (this.running.size > 0) await Promise.all([...this.running.values()]);
    }

    private start(item: PushAvatarWanted, key: string): void {
        const task = this.receive(item)
            .catch((error: unknown): Outcome => (isRefusal(error) ? 'refused' : 'left'))
            .then(outcome => {
                if (outcome === 'refused') this.refusedUntil.set(key, this.now() + PUSH_AVATAR_REFUSED_FOR_MS);
                if (outcome === 'left') this.failed.add(key);
                this.running.delete(item.file);
                this.pump();
            });
        this.running.set(item.file, task);
    }

    private async receive(item: PushAvatarWanted): Promise<Outcome> {
        for (let attempt = 0; attempt < 2; attempt++) {
            const address = await this.deps.read(item.cid, item.uploadId);
            if (!address) return 'refused';
            if (!this.deps.isForeground()) return 'left';
            const { status, base64 } = await this.deps.download(address);
            if (status === 403) continue;
            if (status >= 500) return 'left';
            if (!base64) return 'refused';
            return (await this.deps.store.putUpload(item, base64)) ? 'kept' : 'left';
        }
        return 'refused';
    }

    private isRefused(key: string): boolean {
        return this.now() < (this.refusedUntil.get(key) ?? 0);
    }
}
