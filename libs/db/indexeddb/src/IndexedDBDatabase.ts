import type { CacheType } from '@chatic/bridge-messages';
import { logger } from '@chatic/logger';
import type {
    CursorQueryOptions,
    IndexedDbConnection,
    IndexedDbChatMediaFill,
    IndexedDbChatSearchShard,
    IndexedDbRow,
    IndexedDbWriteBatch,
} from '@chatic/data-local';

import { chatSearchEntry, chatSearchMerges, entryDrop, mergeShardEntries, sameEntry } from './chatSearchShards';
import type { IndexedDbChatSearchMerge } from '@chatic/data-local';

const DB_NAME = 'ChaticWebCacheDB';
const DB_VERSION = 4;
const STORE_NAME = 'cache_store';
export const TYPE_CID_UID_INDEX = 'type_cid_uid';
export const CHAT_PAGINATION_INDEX = 'chat_pagination_index';
export const CHAT_MEDIA_INDEX = 'chat_media_index';

export const UNSENT_CHAT_NO = 0;

const OPEN_ATTEMPTS = 3;

const shardMerger = (store: IDBObjectStore) => {
    const shards = new Map<
        string,
        { loaded: boolean; value?: IndexedDbChatSearchShard; queued: IndexedDbChatSearchMerge[] }
    >();
    const apply = (key: string, merge: IndexedDbChatSearchMerge) => {
        const state = shards.get(key)!;
        const change = mergeShardEntries(state.value, merge);
        if (!change) return;
        if ('put' in change) {
            state.value = change.put;
            store.put(change.put);
        } else {
            state.value = undefined;
            store.delete(change.delete);
        }
    };
    return (merge: IndexedDbChatSearchMerge): void => {
        const key = merge.shard.key;
        const state = shards.get(key);
        if (state?.loaded) return apply(key, merge);
        if (state) {
            state.queued.push(merge);
            return;
        }
        shards.set(key, { loaded: false, queued: [merge] });
        const read = store.get(key);
        read.onsuccess = () => {
            const loaded = shards.get(key)!;
            loaded.loaded = true;
            loaded.value = read.result as IndexedDbChatSearchShard | undefined;
            const queued = loaded.queued.splice(0);
            queued.forEach(next => apply(key, next));
        };
    };
};

export class IndexedDBDatabase implements IndexedDbConnection {
    private dbPromise: Promise<IDBDatabase>;
    private failedOpens = 0;

    constructor() {
        this.dbPromise = this.openDB();
    }

    private openDB(): Promise<IDBDatabase> {
        return new Promise<IDBDatabase>((resolve, reject) => {
            const fail = (error: unknown) => {
                this.failedOpens += 1;
                logger.error('CACHE', 'web cache failed to open', { error, data: { attempt: this.failedOpens } });
                reject(error);
            };
            let request: IDBOpenDBRequest;
            try {
                request = indexedDB.open(DB_NAME, DB_VERSION);
            } catch (error) {
                fail(error);
                return;
            }

            request.onupgradeneeded = event => {
                const db = (event.target as IDBOpenDBRequest).result;
                let store: IDBObjectStore;

                logger.info('CACHE', `web cache schema upgrade v${event.oldVersion} → v${event.newVersion}`, {
                    data: { from: event.oldVersion, to: event.newVersion },
                });

                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
                } else {
                    const transaction = (event.target as IDBOpenDBRequest).transaction;
                    if (!transaction) return;
                    store = transaction.objectStore(STORE_NAME);
                }

                if (store.indexNames.contains('type_cid')) {
                    store.deleteIndex('type_cid');
                }
                if (!store.indexNames.contains(TYPE_CID_UID_INDEX)) {
                    store.createIndex(TYPE_CID_UID_INDEX, ['type', 'cid', 'uid'], { unique: false });
                }
                if (!store.indexNames.contains(CHAT_PAGINATION_INDEX)) {
                    store.createIndex(CHAT_PAGINATION_INDEX, ['type', 'cid', 'uid', 'channel_id', 'chat_no'], {
                        unique: false,
                    });
                }
                if (!store.indexNames.contains(CHAT_MEDIA_INDEX)) {
                    store.createIndex(CHAT_MEDIA_INDEX, ['type', 'cid', 'uid', 'channel_id', 'kind', 'chat_no'], {
                        unique: false,
                    });
                }
            };

            request.onsuccess = () => {
                const db = request.result;
                this.failedOpens = 0;
                db.onclose = () => {
                    logger.warn('CACHE', 'web cache closed unexpectedly — reopening');
                    this.dbPromise = this.openDB();
                };
                db.onversionchange = () => {
                    logger.warn('CACHE', 'web cache version changed in another tab — reopening');
                    db.close();
                    this.dbPromise = this.openDB();
                };
                resolve(db);
            };

            request.onerror = () => fail(request.error);
        });
    }

    private getDB(): Promise<IDBDatabase> {
        const current = this.dbPromise;
        return current.catch(error => {
            if (this.dbPromise !== current) return this.dbPromise;
            if (this.failedOpens >= OPEN_ATTEMPTS) throw error;
            this.dbPromise = this.openDB();
            return this.dbPromise;
        });
    }

    private promisifyRequest<T>(request: IDBRequest<T>): Promise<T> {
        return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    private promisifyTransaction(transaction: IDBTransaction): Promise<void> {
        return new Promise((resolve, reject) => {
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
            transaction.onabort = () => reject(new Error('Transaction aborted'));
        });
    }

    private async readOperation<T>(fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
        const db = await this.getDB();
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        return this.promisifyRequest(fn(store));
    }

    private async writeOperation(fn: (store: IDBObjectStore) => void): Promise<void> {
        const db = await this.getDB();
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        fn(store);
        await this.promisifyTransaction(tx);
    }

    async save<TType extends CacheType>(item: IndexedDbRow<TType>): Promise<void> {
        await this.writeOperation(store => {
            store.put(item);
        });
    }

    async saveAll<TType extends CacheType>(items: IndexedDbRow<TType>[]): Promise<void> {
        if (items.length === 0) return;
        await this.writeOperation(store => {
            items.forEach(item => store.put(item));
        });
    }

    async load<TType extends CacheType>(key: string): Promise<IndexedDbRow<TType> | undefined> {
        return this.readOperation<IndexedDbRow<TType> | undefined>(store => store.get(key));
    }

    async loadKeys<T>(keys: string[]): Promise<Array<T | undefined>> {
        if (keys.length === 0) return [];
        const db = await this.getDB();
        const store = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME);
        return Promise.all(keys.map(key => this.promisifyRequest(store.get(key) as IDBRequest<T | undefined>)));
    }

    async distinctIndexKeys(indexName: string, range: IDBKeyRange): Promise<IDBValidKey[]> {
        const db = await this.getDB();
        return new Promise<IDBValidKey[]>((resolve, reject) => {
            const request = db
                .transaction(STORE_NAME, 'readonly')
                .objectStore(STORE_NAME)
                .index(indexName)
                .openKeyCursor(range, 'nextunique');
            const keys: IDBValidKey[] = [];
            request.onsuccess = () => {
                const cursor = request.result;
                if (!cursor) {
                    resolve(keys);
                    return;
                }
                keys.push(cursor.key);
                cursor.continue();
            };
            request.onerror = () => reject(request.error);
        });
    }

    async loadAll<TType extends CacheType>(
        indexName: string,
        key: IDBValidKey | IDBKeyRange
    ): Promise<IndexedDbRow<TType>[]> {
        return this.readOperation<IndexedDbRow<TType>[]>(store => {
            const index = store.index(indexName);
            return index.getAll(key);
        });
    }

    async loadWithCursor<TType extends CacheType>(options: CursorQueryOptions<TType>): Promise<IndexedDbRow<TType>[]> {
        const db = await this.getDB();
        return new Promise<IndexedDbRow<TType>[]>((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const index = store.index(options.indexName);
            const request = index.openCursor(options.range, options.direction);
            const results: IndexedDbRow<TType>[] = [];

            request.onsuccess = event => {
                const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
                if (cursor) {
                    const item = cursor.value as IndexedDbRow<TType>;
                    if (options.filter(item)) {
                        results.push(item);
                    }
                    if (results.length >= options.limit) {
                        resolve(results);
                        return;
                    }
                    cursor.continue();
                } else {
                    resolve(results);
                }
            };
            request.onerror = () => reject(request.error);
        });
    }

    async delete(key: string): Promise<void> {
        await this.writeOperation(store => {
            store.delete(key);
        });
    }

    async deleteAll(keys: string[]): Promise<void> {
        if (keys.length === 0) return;
        await this.writeOperation(store => {
            keys.forEach(key => store.delete(key));
        });
    }

    async clearAll(indexName: string, key: IDBValidKey): Promise<void> {
        const keysToDelete = await this.readOperation<IDBValidKey[]>(store => {
            const index = store.index(indexName);
            return index.getAllKeys(key);
        });
        if (keysToDelete.length > 0) {
            await this.deleteAll(keysToDelete as string[]);
        }
    }

    async findNewestKeyBeyond(indexName: string, range: IDBKeyRange, skip: number): Promise<IDBValidKey | null> {
        const db = await this.getDB();
        return new Promise<IDBValidKey | null>((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const request = tx.objectStore(STORE_NAME).index(indexName).openKeyCursor(range, 'prev');
            let advanced = false;

            request.onsuccess = () => {
                const cursor = request.result;
                if (!cursor) {
                    resolve(null);
                    return;
                }
                if (!advanced && skip > 0) {
                    advanced = true;
                    cursor.advance(skip);
                    return;
                }
                resolve(cursor.key);
            };
            request.onerror = () => reject(request.error);
        });
    }

    async writeBatch(batch: IndexedDbWriteBatch): Promise<void> {
        const db = await this.getDB();
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const done = this.promisifyTransaction(tx);
        try {
            const store = tx.objectStore(STORE_NAME);
            const mergeShard = shardMerger(store);
            const merges = (batch.mergeSearchShards ?? []).map(merge => ({ ...merge, entries: { ...merge.entries } }));
            const applyMerges = () =>
                merges
                    .filter(
                        merge =>
                            Object.keys(merge.entries).length > 0 ||
                            merge.dropIds?.length ||
                            merge.dropAtOrBelow !== undefined
                    )
                    .forEach(mergeShard);
            const drops = batch.dropSearchEntries ?? [];
            const written = new Map<string, IndexedDbChatSearchMerge>();
            for (const merge of merges) for (const id of Object.keys(merge.entries)) written.set(id, merge);
            let pendingDrops = drops.length;
            drops.forEach(rowKey => {
                const read = store.get(rowKey);
                read.onsuccess = () => {
                    const row = read.result as IndexedDbRow<'chat'> | undefined;
                    if (row) {
                        const drop = entryDrop(row);
                        const next = written.get(row.id);
                        if (!next || next.shard.key !== drop.shard.key) mergeShard(drop);
                        else if (sameEntry(next.entries[row.id], chatSearchEntry(row.data, row.chat_no ?? 0))) {
                            delete next.entries[row.id];
                        }
                    }
                    if (--pendingDrops === 0) applyMerges();
                };
            });
            batch.deleteKeys?.forEach(key => store.delete(key));
            batch.deleteRanges?.forEach(range => store.delete(range));
            batch.put?.forEach(record => store.put(record));
            if (drops.length === 0) applyMerges();
            batch.fillSearchRows?.forEach(rowKey => {
                const read = store.get(rowKey);
                read.onsuccess = () => {
                    const row = read.result as IndexedDbRow<'chat'> | undefined;
                    if (row) chatSearchMerges(row, [row], { onlyAbsent: true }).forEach(mergeShard);
                };
            });
        } catch (error) {
            done.catch(() => undefined);
            tx.abort();
            throw error;
        }
        await done;
    }

    async walkIndex<T>(
        indexName: string,
        range: IDBKeyRange,
        direction: IDBCursorDirection,
        visit: (record: T) => boolean
    ): Promise<void> {
        const db = await this.getDB();
        return new Promise<void>((resolve, reject) => {
            const request = db
                .transaction(STORE_NAME, 'readonly')
                .objectStore(STORE_NAME)
                .index(indexName)
                .openCursor(range, direction);
            request.onsuccess = () => {
                const cursor = request.result;
                if (!cursor || !visit(cursor.value as T)) {
                    resolve();
                    return;
                }
                cursor.continue();
            };
            request.onerror = () => reject(request.error);
        });
    }

    async applyChatMediaFill(fills: IndexedDbChatMediaFill[], version: number): Promise<number> {
        if (fills.length === 0) return 0;
        const db = await this.getDB();
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const done = this.promisifyTransaction(tx);
        const store = tx.objectStore(STORE_NAME);
        let applied = 0;
        for (const fill of fills) {
            const read = store.get(fill.chatKey);
            read.onsuccess = () => {
                const row = read.result as IndexedDbRow<'chat'> | undefined;
                const rowVersion =
                    (row?.data as { mediaEntriesVersion?: number } | undefined)?.mediaEntriesVersion ?? 0;
                if (!row || rowVersion >= version) return;
                store.delete(fill.entriesRange);
                for (const entry of fill.entries) {
                    store.put({ ...entry, channel_id: row.channel_id ?? '', chat_no: row.chat_no ?? 0 });
                }
                applied += 1;
            };
        }
        await done;
        return applied;
    }

    async count(indexName: string, range: IDBKeyRange): Promise<number> {
        return this.readOperation<number>(store => store.index(indexName).count(range));
    }

    async clearByRange(indexName: string, range: IDBKeyRange): Promise<number> {
        const keysToDelete = await this.readOperation<IDBValidKey[]>(store => {
            const index = store.index(indexName);
            return index.getAllKeys(range);
        });
        if (keysToDelete.length > 0) {
            await this.deleteAll(keysToDelete as string[]);
        }
        return keysToDelete.length;
    }
}
