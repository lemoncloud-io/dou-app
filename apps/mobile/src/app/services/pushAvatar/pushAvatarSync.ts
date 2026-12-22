import type { PushAvatarProfile, PushAvatarStore } from './PushAvatarStore';

export const PUSH_AVATAR_FILL_BATCH = 20;

export interface PushAvatarProfileRow {
    cid: string;
    uid: string;
    profile: PushAvatarProfile;
}

export interface PushAvatarSyncDeps {
    store: PushAvatarStore;
    signedInUids: () => Promise<ReadonlySet<string> | null>;
    profileRows: (uids: readonly string[], offset: number, limit: number) => Promise<PushAvatarProfileRow[]>;
    pause?: () => Promise<void>;
}

const nextTick = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

export const syncPushAvatars = async ({
    store,
    signedInUids,
    profileRows,
    pause = nextTick,
}: PushAvatarSyncDeps): Promise<void> => {
    const uids = await signedInUids();
    if (!uids) return;
    await store.dropAccountsExcept(uids);
    if (uids.size === 0) return;

    const room = await store.fillRoom();
    const accounts = [...uids];
    for (let offset = 0; room.bytes > 0; offset += PUSH_AVATAR_FILL_BATCH) {
        const rows = await profileRows(accounts, offset, PUSH_AVATAR_FILL_BATCH);
        for (const row of rows) await store.fill(row.cid, row.uid, [row.profile], room);
        if (rows.length < PUSH_AVATAR_FILL_BATCH) break;
        await pause();
    }
};

export const createPushAvatarSyncRunner = (deps: () => PushAvatarSyncDeps, onError: (error: unknown) => void) => {
    let running: Promise<void> | null = null;
    return (): Promise<void> => {
        running ??= syncPushAvatars(deps())
            .catch(onError)
            .finally(() => {
                running = null;
            });
        return running;
    };
};

type TokenLike = { uid?: unknown; id?: unknown } | null | undefined;

const uidOfToken = (token: TokenLike): string | null => {
    const uid = token?.uid ?? token?.id;
    return typeof uid === 'string' && uid && uid !== 'default' ? uid : null;
};

const parse = (raw: string | undefined): unknown => {
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
};

export const RELAY_TOKEN_KEY = 'chatic-relay-token';
export const CLOUD_TOKEN_KEY = 'chatic-cloud-token';
export const CLOUD_TOKEN_CACHE_KEY = 'chatic-cloud-token-cache';

export const signedInUidsFromVault = (values: Record<string, string>): Set<string> => {
    const uids = new Set<string>();
    const add = (token: TokenLike) => {
        const uid = uidOfToken(token);
        if (uid) uids.add(uid);
    };
    add(parse(values[RELAY_TOKEN_KEY]) as TokenLike);
    add(parse(values[CLOUD_TOKEN_KEY]) as TokenLike);
    const cache = parse(values[CLOUD_TOKEN_CACHE_KEY]);
    if (cache && typeof cache === 'object') {
        for (const entry of Object.values(cache as Record<string, { cloudToken?: TokenLike }>)) add(entry?.cloudToken);
    }
    return uids;
};
