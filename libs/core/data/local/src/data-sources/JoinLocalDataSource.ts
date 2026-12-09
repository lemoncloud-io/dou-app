import type { DomainJoin, DomainJoinListPayload, DomainListResult } from '@chatic/data-model';
import { createDomainListResult, RELAY_CLOUD_ID } from '@chatic/data-model';
import type { DataContextProvider } from '@chatic/data-model';
import type { ScopedCacheStorage } from '../ports';
import {
    BaseLocalDataSource,
    type ILocalDataSource,
    type LocalDataSourceCallback,
    type LocalDataSourceContextOverride,
    type LocalDataSourceUnsubscribe,
} from './types';

export interface IJoinLocalDataSource
    extends ILocalDataSource<DomainJoin, DomainJoinListPayload, DomainListResult<DomainJoin>> {}

const cursorOf = (join: Partial<DomainJoin> | null | undefined): number | undefined => {
    if (!join) return undefined;
    const { readNo, chatNo } = join;
    if (readNo === undefined && chatNo === undefined) return undefined;
    return Math.max(readNo ?? 0, chatNo ?? 0);
};

const mergeJoin = (existing: DomainJoin | null | undefined, item: Partial<DomainJoin>, id: string, cid: string) => {
    const merged: DomainJoin = {
        ...(existing ?? ({} as DomainJoin)),
        ...item,
        id,
        cid,
        channelId: item.channelId ?? existing?.channelId ?? '',
        userId: item.userId ?? existing?.userId ?? '',
        joined: item.joined ?? existing?.joined ?? 1,
        readNo: item.readNo ?? existing?.readNo ?? 0,
    };

    const stored = cursorOf(existing);
    const incoming = cursorOf(item);
    if (stored !== undefined && incoming !== undefined && incoming < stored) {
        merged.readNo = existing?.readNo ?? 0;
        merged.chatNo = existing?.chatNo;
        merged.metaNo = existing?.metaNo;
    }
    return merged;
};

export class JoinLocalDataSource extends BaseLocalDataSource<'join'> implements IJoinLocalDataSource {
    constructor(contextProvider: DataContextProvider, storages: ScopedCacheStorage<'join'>) {
        super(contextProvider, storages);
    }

    public async cacheRead(id: string, contextOverride?: LocalDataSourceContextOverride): Promise<DomainJoin | null> {
        const requiredId = this.assertRequiredString(id, 'id');
        return this.storage(contextOverride).load(requiredId);
    }

    public async cacheReadList(
        query: DomainJoinListPayload,
        contextOverride?: LocalDataSourceContextOverride
    ): Promise<DomainListResult<DomainJoin> | null> {
        const channelId = this.assertRequiredString(query?.channelId, 'channelId');

        const allItems = await this.storage(contextOverride).loadAll();
        let list = allItems.filter(item => item.channelId === channelId);

        if (query?.activeOnly) {
            list = list.filter(item => item.joined === 1 || item.joined === undefined);
        }

        return createDomainListResult(list, {
            total: list.length,
            source: 'local',
        });
    }

    public observeItem(
        id: string,
        callback: LocalDataSourceCallback<DomainJoin | null>,
        contextOverride?: LocalDataSourceContextOverride
    ): LocalDataSourceUnsubscribe {
        return this.observeItemQuery(id, () => this.cacheRead(id, contextOverride), callback, contextOverride);
    }

    public observeList(
        query: DomainJoinListPayload,
        callback: LocalDataSourceCallback<DomainListResult<DomainJoin> | null>,
        contextOverride?: LocalDataSourceContextOverride
    ): LocalDataSourceUnsubscribe {
        return this.observeListQuery(
            this.getListKey(query, contextOverride),
            () => this.cacheReadList(query, contextOverride),
            callback
        );
    }

    public async cacheWrite(
        item: Partial<DomainJoin>,
        contextOverride?: LocalDataSourceContextOverride
    ): Promise<void> {
        const scope = this.resolveContext(contextOverride);
        const id = this.assertRequiredString(this.normalizeJoinId(item.id, item.channelId, item.userId), 'id');

        const storage = this.storage(scope);
        const existing = await storage.load(id);
        const cid = scope.cid || RELAY_CLOUD_ID;
        const merged = mergeJoin(existing, item, id, cid);

        await storage.save(id, merged);
        this.scheduleItemReemit([id], scope);
        this.scheduleListReemit(this.getAffectedListPrefixes([existing?.channelId, merged.channelId], scope));
    }

    public async cacheWriteMany(
        items: Array<Partial<DomainJoin>>,
        contextOverride?: LocalDataSourceContextOverride
    ): Promise<void> {
        const scope = this.resolveContext(contextOverride);
        const validItems = items
            .map(item => ({
                ...item,
                id: this.normalizeJoinId(item.id, item.channelId, item.userId),
            }))
            .filter(item => !!item.id);
        if (validItems.length === 0) return;

        const cid = scope.cid || RELAY_CLOUD_ID;
        const storage = this.storage(scope);
        const existingById = this.indexById(await storage.loadMany(validItems.map(item => item.id!)));

        const mergedList = validItems.map(item => mergeJoin(existingById.get(item.id!), item, item.id!, cid));

        await storage.saveAll(mergedList);
        this.scheduleItemReemit(validItems.map(item => item.id!).filter(Boolean), scope);
        this.scheduleListReemit(
            this.getAffectedListPrefixes(
                mergedList.flatMap(item => [existingById.get(item.id)?.channelId, item.channelId]),
                scope
            )
        );
    }

    public async cacheDelete(id: string, contextOverride?: LocalDataSourceContextOverride): Promise<void> {
        const scope = this.resolveContext(contextOverride);
        const requiredId = this.assertRequiredString(id, 'id');
        const storage = this.storage(scope);
        const existing = await storage.load(requiredId);
        await storage.delete(requiredId);
        this.scheduleItemReemit([requiredId], scope);
        this.scheduleListReemit(this.getAffectedListPrefixes([existing?.channelId], scope));
    }

    public async cacheDeleteMany(ids: string[], contextOverride?: LocalDataSourceContextOverride): Promise<void> {
        const scope = this.resolveContext(contextOverride);
        const validIds = ids.filter(Boolean);
        if (validIds.length === 0) return;
        const storage = this.storage(scope);
        const existingItems = await storage.loadMany(validIds);
        await storage.deleteAll(validIds);
        this.scheduleItemReemit(validIds, scope);
        this.scheduleListReemit(
            this.getAffectedListPrefixes(
                existingItems.map(item => item.channelId),
                scope
            )
        );
    }

    public async cacheClear(contextOverride?: LocalDataSourceContextOverride): Promise<void> {
        await this.storage(contextOverride).clearAll();
        this.scheduleFullReemit();
    }

    private getListKey(query: DomainJoinListPayload, contextOverride?: LocalDataSourceContextOverride): string {
        return this.createListObserverKey(
            ['joins', `channel:${query.channelId || '__none__'}`, `active:${query.activeOnly ? 1 : 0}`],
            contextOverride
        );
    }

    private normalizeJoinId(id?: string, channelId?: string, userId?: string): string {
        if (!id) return '';
        if (id.includes('@')) return id;
        if (channelId && userId && id === `${channelId}:${userId}`) {
            return `${channelId}@${userId}`;
        }
        return id;
    }

    private getAffectedListPrefixes(
        channelIds: Array<string | undefined>,
        contextOverride?: LocalDataSourceContextOverride
    ): string[] {
        const scopeKey = this.getScopeKey(contextOverride);
        const uniqueChannels = Array.from(new Set(channelIds.map(channelId => channelId || '__none__')));
        return uniqueChannels.map(channelId => `${scopeKey}|joins|channel:${channelId}|`);
    }
}
