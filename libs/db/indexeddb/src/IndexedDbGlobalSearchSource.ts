import type { CacheChannelView, CacheChatView, CacheJoinView, CacheSiteView, CacheType } from '@chatic/bridge-messages';
import type {
    AdapterScope,
    GlobalCacheContext,
    GlobalCacheContextQuery,
    GlobalCacheRef,
    GlobalCacheSearchQuery,
    GlobalCacheSearchResult,
    DbSearchSource,
    IndexedDbChatSearchMerge,
    IndexedDbChatSearchShard,
    IndexedDbConnection,
    IndexedDbRow,
} from '@chatic/data-local';
import { globalCacheRefKey } from '@chatic/data-local';
import { isEventChat } from '@chatic/data-model';
import { logger } from '@chatic/logger';
import { CHAT_PAGINATION_INDEX, TYPE_CID_UID_INDEX } from './IndexedDBDatabase';
import { CHAT_SEARCH_TYPE, chatRowKey, indexedIds, matchShards, shardsCanAnswer } from './chatSearchShards';

type SearchableType = 'channel' | 'site';

const includesKeyword = (value: string | undefined, keyword: string): boolean =>
    typeof value === 'string' && value.toLowerCase().includes(keyword);

const FILL_ROWS_PER_BATCH = 2000;

const VERIFY_BATCH = 200;

const newestFirst = (a: CacheChatView, b: CacheChatView): number => (b.createdAt ?? 0) - (a.createdAt ?? 0);

const shown = (chat: CacheChatView): boolean => !chat.hidden && !isEventChat(chat);

const untilShown = (chats: CacheChatView[], limit: number): CacheChatView[] => {
    if (!Number.isFinite(limit)) return chats;
    let count = 0;
    const kept: CacheChatView[] = [];
    for (const chat of chats) {
        if (count >= limit) break;
        kept.push(chat);
        if (shown(chat)) count++;
    }
    return kept;
};

const fillsByConnection = new WeakMap<IndexedDbConnection, Map<string, Promise<void>>>();

const dedupeRefs = (refs: GlobalCacheRef[]): GlobalCacheRef[] => {
    const seen = new Map<string, GlobalCacheRef>();
    refs.forEach(ref => {
        if (!ref.cid || !ref.channelId) return;
        seen.set(globalCacheRefKey(ref.cid, ref.channelId), ref);
    });
    return [...seen.values()];
};

export class IndexedDbGlobalSearchSource implements DbSearchSource {
    private readonly fills: Map<string, Promise<void>>;

    constructor(private readonly db: IndexedDbConnection) {
        const fills = fillsByConnection.get(db) ?? new Map<string, Promise<void>>();
        fillsByConnection.set(db, fills);
        this.fills = fills;
    }

    async search(keyword: string, query: GlobalCacheSearchQuery): Promise<GlobalCacheSearchResult> {
        const trimmed = keyword.trim().toLowerCase();
        if (!trimmed) {
            return { channels: [], sites: [], chats: [] };
        }

        const [channelRows, siteRows, chats] = await Promise.all([
            this.scan<'channel'>('channel', query),
            this.scan<'site'>('site', query),
            this.searchChats(trimmed, query),
        ]);

        return {
            channels: channelRows
                .map(row => row.data as CacheChannelView)
                .filter(item => includesKeyword(item.name, trimmed)),
            sites: siteRows.map(row => row.data as CacheSiteView).filter(item => includesKeyword(item.name, trimmed)),
            chats,
        };
    }

    private async searchChats(keyword: string, query: GlobalCacheSearchQuery): Promise<CacheChatView[]> {
        const limit = query.chatLimit && query.chatLimit > 0 ? query.chatLimit : Infinity;
        const scopes = query.cid ? [{ cid: query.cid, uid: query.uid }] : await this.chatScopes(query.uid);
        const perScope = await Promise.all(scopes.map(scope => this.searchScope(keyword, scope, limit)));
        return untilShown(perScope.flat().sort(newestFirst), limit);
    }

    private async chatScopes(uid: string): Promise<AdapterScope[]> {
        const keys = await this.db.distinctIndexKeys(TYPE_CID_UID_INDEX, IDBKeyRange.bound(['chat'], ['chat', []]));
        return keys
            .map(key => key as [string, string, string])
            .filter(([, , keyUid]) => keyUid === uid)
            .map(([, cid]) => ({ cid, uid }));
    }

    private async searchScope(keyword: string, scope: AdapterScope, limit: number): Promise<CacheChatView[]> {
        const [shardRows, rowCount] = await Promise.all([
            this.db.loadAll(TYPE_CID_UID_INDEX, [CHAT_SEARCH_TYPE, scope.cid, scope.uid]),
            this.db.count(TYPE_CID_UID_INDEX, IDBKeyRange.only(['chat', scope.cid, scope.uid])),
        ]);
        const shards = shardRows as unknown as IndexedDbChatSearchShard[];
        if (rowCount > indexedIds(shards) || !shardsCanAnswer(keyword)) return this.scanAndFill(keyword, scope);

        const found: CacheChatView[] = [];
        const orphans: IndexedDbChatSearchMerge[] = [];
        let shownCount = 0;
        const candidates = matchShards(shards, keyword);
        for (let start = 0; start < candidates.length && shownCount < limit; start += VERIFY_BATCH) {
            const batch = candidates.slice(start, start + VERIFY_BATCH);
            const rows = await this.db.loadKeys<IndexedDbRow<'chat'>>(
                batch.map(({ id }) => chatRowKey(scope.cid, scope.uid, id))
            );
            rows.forEach((row, index) => {
                const chat = row?.data as CacheChatView | undefined;
                if (!chat) {
                    orphans.push({ shard: batch[index].shard, entries: {}, dropIds: [batch[index].id] });
                } else if (includesKeyword(chat.content, keyword)) {
                    found.push(chat);
                    if (shown(chat)) shownCount++;
                }
            });
        }
        if (orphans.length > 0) {
            this.db
                .writeBatch({ mergeSearchShards: orphans })
                .catch(error => logger.warn('CACHE', 'stale search entries could not be dropped', { error }));
        }
        return found;
    }

    private async scanAndFill(keyword: string, scope: AdapterScope): Promise<CacheChatView[]> {
        const rows = await this.db.loadAll<'chat'>(TYPE_CID_UID_INDEX, ['chat', scope.cid, scope.uid]);
        const fillKey = `${scope.cid}:${scope.uid}`;
        if (!this.fills.has(fillKey)) {
            const fill = this.fill(rows.map(row => row.key))
                .catch(error =>
                    logger.warn('CACHE', 'search shards could not be filled — search scans rows until they are', {
                        error,
                    })
                )
                .finally(() => this.fills.delete(fillKey));
            this.fills.set(fillKey, fill);
        }
        return rows.map(row => row.data as CacheChatView).filter(chat => includesKeyword(chat.content, keyword));
    }

    private async fill(rowKeys: string[]): Promise<void> {
        for (let start = 0; start < rowKeys.length; start += FILL_ROWS_PER_BATCH) {
            await this.db.writeBatch({ fillSearchRows: rowKeys.slice(start, start + FILL_ROWS_PER_BATCH) });
        }
    }

    async resolveContext(query: GlobalCacheContextQuery): Promise<GlobalCacheContext> {
        const context: GlobalCacheContext = {
            channelsByRef: {},
            sitesByRef: {},
            joinsByRef: {},
            lastChatsByRef: {},
        };

        const cids = [...new Set(query.cids)];
        const refs = dedupeRefs(query.channelRefs);
        if (cids.length === 0 && refs.length === 0) return context;

        await Promise.all(
            cids.map(async cid => {
                const [channels, sites, joins] = await Promise.all([
                    this.loadPartition<'channel'>('channel', cid, query.uid),
                    this.loadPartition<'site'>('site', cid, query.uid),
                    this.loadPartition<'join'>('join', cid, query.uid),
                ]);

                channels.forEach(row => {
                    context.channelsByRef[globalCacheRefKey(cid, row.id)] = row.data as CacheChannelView;
                });
                sites.forEach(row => {
                    context.sitesByRef[globalCacheRefKey(cid, row.id)] = row.data as CacheSiteView;
                });
                joins.forEach(row => {
                    const join = row.data as CacheJoinView;
                    if (!join.channelId || join.userId !== query.uid) return;
                    context.joinsByRef[globalCacheRefKey(cid, join.channelId)] = join;
                });
            })
        );

        await Promise.all(
            refs.map(async ref => {
                const rows = await this.db.loadWithCursor<'chat'>({
                    indexName: CHAT_PAGINATION_INDEX,
                    range: IDBKeyRange.bound(
                        ['chat', ref.cid, query.uid, ref.channelId],
                        ['chat', ref.cid, query.uid, ref.channelId, []]
                    ),
                    direction: 'prev',
                    limit: 1,
                    filter: row => (row.chat_no ?? 0) > 0,
                });
                const newest = rows[0];
                if (newest) {
                    context.lastChatsByRef[globalCacheRefKey(ref.cid, ref.channelId)] = newest.data as CacheChatView;
                }
            })
        );

        return context;
    }

    private async loadPartition<TType extends CacheType>(
        type: TType,
        cid: string,
        uid: string
    ): Promise<IndexedDbRow<TType>[]> {
        return this.db.loadAll<TType>(TYPE_CID_UID_INDEX, [type, cid, uid]);
    }

    private async scan<TType extends SearchableType>(
        type: TType,
        query: GlobalCacheSearchQuery
    ): Promise<IndexedDbRow<TType>[]> {
        if (query.cid) return this.db.loadAll<TType>(TYPE_CID_UID_INDEX, [type, query.cid, query.uid]);
        const range = IDBKeyRange.bound([type], [type, []]);
        const rows = await this.db.loadAll<TType>(TYPE_CID_UID_INDEX, range);

        return rows.filter(row => row.uid === query.uid && (!query.cid || row.cid === query.cid));
    }
}
