import type { CacheProfileView, ProfileQueryOptions } from '@chatic/bridge-messages';
import type { ICacheDataSource } from '@chatic/db-sqlite';

import type { PushAvatarStore } from './PushAvatarStore';

type ProfileDataSource = ICacheDataSource<CacheProfileView, ProfileQueryOptions>;

export class PushAvatarProfileDataSource implements ProfileDataSource {
    constructor(
        private readonly inner: ProfileDataSource,
        private readonly store: PushAvatarStore
    ) {}

    public fetch(id: string, cid?: string, uid?: string): Promise<CacheProfileView | null> {
        return this.inner.fetch(id, cid, uid);
    }

    public fetchMany(ids: string[], cid?: string, uid?: string): Promise<CacheProfileView[]> {
        return this.inner.fetchMany
            ? this.inner.fetchMany(ids, cid, uid)
            : Promise.all(ids.map(id => this.inner.fetch(id, cid, uid))).then(rows =>
                  rows.filter((row): row is CacheProfileView => !!row)
              );
    }

    public fetchAll(cid?: string, query?: ProfileQueryOptions, uid?: string): Promise<CacheProfileView[]> {
        return this.inner.fetchAll(cid, query, uid);
    }

    public async save(id: string, item: CacheProfileView, cid: string, uid: string): Promise<void> {
        await this.inner.save(id, item, cid, uid);
        void this.store.put(cid, uid, [item]);
    }

    public async saveAll(items: { id: string; data: CacheProfileView }[], cid: string, uid: string): Promise<void> {
        await this.inner.saveAll(items, cid, uid);
        void this.store.put(
            cid,
            uid,
            items.map(item => item.data)
        );
    }

    public async remove(id: string, cid: string, uid: string): Promise<void> {
        await this.removeAll([id], cid, uid);
    }

    public async removeAll(ids: string[], cid: string, uid: string): Promise<void> {
        const removed = await this.fetchMany(ids, cid, uid).catch(() => [] as CacheProfileView[]);
        await this.inner.removeAll(ids, cid, uid);
        void this.store.remove(cid, uid, removed);
    }

    public async clear(cid?: string, uid?: string): Promise<void> {
        await this.inner.clear(cid, uid);
        void this.store.clear({ cid, uid });
    }
}
