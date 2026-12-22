import type { CacheChatView } from '@chatic/bridge-messages';
import type {
    AdapterScope,
    IndexedDbChatSearchEntry,
    IndexedDbChatSearchMerge,
    IndexedDbChatSearchShard,
} from '@chatic/data-local';

export const CHAT_SEARCH_TYPE = 'chatsearch';

export const CHAT_SEARCH_BLOCK_SIZE = 50;

const BLOCK_WIDTH = 10;

const UNSENT_BLOCK = 'u';

interface ShardableRow {
    id: string;
    channel_id?: string;
    chat_no?: number;
    data: unknown;
}

export const chatRowKey = (cid: string, uid: string, id: string): string => `chat:${cid}:${uid}:${id}`;

const shardPrefix = (cid: string, uid: string, channelId: string): string =>
    `${CHAT_SEARCH_TYPE}:${cid}:${uid}:${channelId}\u0000`;

const blockLabel = (block: number): string => String(block).padStart(BLOCK_WIDTH, '0');

export const chatSearchBlockOf = (chatNo: number | undefined): string =>
    chatNo && chatNo > 0 ? blockLabel(Math.floor(chatNo / CHAT_SEARCH_BLOCK_SIZE)) : UNSENT_BLOCK;

export const chatSearchShardKey = (cid: string, uid: string, channelId: string, chatNo: number | undefined): string =>
    `${shardPrefix(cid, uid, channelId)}${chatSearchBlockOf(chatNo)}`;

export const channelSearchShardRange = (cid: string, uid: string, channelId: string): IDBKeyRange => {
    const prefix = shardPrefix(cid, uid, channelId);
    return IDBKeyRange.bound(prefix, `${prefix}\uffff`);
};

export const evictedSearchShardRange = (
    cid: string,
    uid: string,
    channelId: string,
    boundaryNo: number
): IDBKeyRange | null => {
    const lastWholeBlock = Math.floor((boundaryNo + 1) / CHAT_SEARCH_BLOCK_SIZE) - 1;
    if (lastWholeBlock < 0) return null;
    const prefix = shardPrefix(cid, uid, channelId);
    return IDBKeyRange.bound(`${prefix}${blockLabel(0)}`, `${prefix}${blockLabel(lastWholeBlock)}`);
};

const ENTRY_SEPARATOR = '\u0001';

const FIELD_SEPARATOR = '\u0002';

export const chatSearchText = (chat: Pick<CacheChatView, 'content'> | undefined): string =>
    typeof chat?.content === 'string'
        ? chat.content.toLowerCase().replaceAll(ENTRY_SEPARATOR, ' ').replaceAll(FIELD_SEPARATOR, ' ')
        : '';

export const shardsCanAnswer = (keyword: string): boolean =>
    !keyword.includes(ENTRY_SEPARATOR) && !keyword.includes(FIELD_SEPARATOR);

export const packEntries = (entries: Map<string, IndexedDbChatSearchEntry>): string => {
    const parts: string[] = [];
    for (const [id, [text, createdAt, chatNo]] of entries) {
        parts.push(`${id}${FIELD_SEPARATOR}${createdAt}${FIELD_SEPARATOR}${chatNo}${FIELD_SEPARATOR}${text}`);
    }
    return parts.join(ENTRY_SEPARATOR);
};

export const unpackEntries = (packed: unknown): Map<string, IndexedDbChatSearchEntry> => {
    const entries = new Map<string, IndexedDbChatSearchEntry>();
    if (typeof packed !== 'string' || !packed) return entries;
    for (const part of packed.split(ENTRY_SEPARATOR)) {
        const a = part.indexOf(FIELD_SEPARATOR);
        const b = part.indexOf(FIELD_SEPARATOR, a + 1);
        const c = part.indexOf(FIELD_SEPARATOR, b + 1);
        entries.set(part.slice(0, a), [part.slice(c + 1), Number(part.slice(a + 1, b)), Number(part.slice(b + 1, c))]);
    }
    return entries;
};

const countEntries = (packed: unknown): number => {
    if (typeof packed !== 'string' || !packed) return 0;
    let count = 1;
    for (let at = packed.indexOf(ENTRY_SEPARATOR); at >= 0; at = packed.indexOf(ENTRY_SEPARATOR, at + 1)) count++;
    return count;
};

export const sameEntry = (a: IndexedDbChatSearchEntry, b: IndexedDbChatSearchEntry): boolean =>
    a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

export const chatSearchEntry = (chat: CacheChatView | undefined, chatNo = 0): IndexedDbChatSearchEntry => [
    chatSearchText(chat),
    typeof chat?.createdAt === 'number' ? chat.createdAt : 0,
    chatNo,
];

const shardOf = (
    scope: AdapterScope,
    channelId: string,
    chatNo: number | undefined
): Omit<IndexedDbChatSearchShard, 'packed'> => ({
    key: chatSearchShardKey(scope.cid, scope.uid, channelId, chatNo),
    type: CHAT_SEARCH_TYPE,
    cid: scope.cid,
    uid: scope.uid,
    channel_id: channelId,
});

export const chatSearchMerges = (
    scope: AdapterScope,
    rows: ShardableRow[],
    options: { onlyAbsent?: boolean } = {}
): IndexedDbChatSearchMerge[] => {
    const byKey = new Map<string, IndexedDbChatSearchMerge>();
    const latest = new Map<string, ShardableRow>();
    for (const row of rows) latest.set(row.id, row);
    for (const row of latest.values()) {
        const channelId = row.channel_id ?? '';
        const key = chatSearchShardKey(scope.cid, scope.uid, channelId, row.chat_no);
        let merge = byKey.get(key);
        if (!merge) {
            merge = {
                shard: shardOf(scope, channelId, row.chat_no),
                entries: {},
                ...(options.onlyAbsent ? { onlyAbsent: true } : {}),
            };
            byKey.set(key, merge);
        }
        merge.entries[row.id] = chatSearchEntry(row.data as CacheChatView, row.chat_no ?? 0);
    }
    return [...byKey.values()];
};

export const evictionTrim = (
    scope: AdapterScope,
    channelId: string,
    boundaryNo: number
): IndexedDbChatSearchMerge | null =>
    (boundaryNo + 1) % CHAT_SEARCH_BLOCK_SIZE === 0
        ? null
        : { shard: shardOf(scope, channelId, boundaryNo), entries: {}, dropAtOrBelow: boundaryNo };

export const entryDrop = (row: ShardableRow & { cid: string; uid: string }): IndexedDbChatSearchMerge => ({
    shard: shardOf(row, row.channel_id ?? '', row.chat_no),
    entries: {},
    dropIds: [row.id],
});

export type ShardChange = { put: IndexedDbChatSearchShard } | { delete: string } | null;

export const mergeShardEntries = (
    existing: IndexedDbChatSearchShard | undefined,
    merge: IndexedDbChatSearchMerge
): ShardChange => {
    const entries = unpackEntries(existing?.packed);
    let changed = false;
    for (const id of merge.dropIds ?? []) {
        if (entries.delete(id)) changed = true;
    }
    if (merge.dropAtOrBelow !== undefined) {
        for (const [id, entry] of entries) {
            if (entry[2] > 0 && entry[2] <= merge.dropAtOrBelow) {
                entries.delete(id);
                changed = true;
            }
        }
    }
    for (const [id, entry] of Object.entries(merge.entries)) {
        const current = entries.get(id);
        if (current && (merge.onlyAbsent || sameEntry(current, entry))) continue;
        entries.set(id, entry);
        changed = true;
    }
    if (!changed) return null;
    if (entries.size === 0) return existing ? { delete: merge.shard.key } : null;
    return { put: { ...merge.shard, packed: packEntries(entries) } };
};

export interface ChatSearchCandidate {
    id: string;
    createdAt: number;
    shard: Omit<IndexedDbChatSearchShard, 'packed'>;
}

export const matchShards = (shards: IndexedDbChatSearchShard[], keyword: string): ChatSearchCandidate[] => {
    const seen = new Set<string>();
    const found: ChatSearchCandidate[] = [];
    for (const shard of shards) {
        if (typeof shard.packed !== 'string' || !shard.packed.includes(keyword)) continue;
        const owner = {
            key: shard.key,
            type: shard.type,
            cid: shard.cid,
            uid: shard.uid,
            channel_id: shard.channel_id,
        };
        for (const [id, [text, createdAt]] of unpackEntries(shard.packed)) {
            if (seen.has(id) || !text.includes(keyword)) continue;
            seen.add(id);
            found.push({ id, createdAt, shard: owner });
        }
    }
    return found.sort((a, b) => b.createdAt - a.createdAt);
};

export const indexedIds = (shards: IndexedDbChatSearchShard[]): number =>
    shards.reduce((total, shard) => total + countEntries(shard.packed), 0);
