import type { BackfillRange, ISyncMetaLocalDataSource, LocalDataSourceContextOverride } from '@chatic/data-local';
import type { DataContextProvider } from './types';
import { BaseRepository, type DisposableRepository } from './types';

export interface ISyncMetaRepository extends DisposableRepository {
    getSyncedAt(kind: string): Promise<number>;
    setSyncedAt(kind: string, syncedAt: number): Promise<void>;
    readBackfillRange(kind: string, unitKey: string): Promise<BackfillRange | null>;
    writeBackfillRange(kind: string, unitKey: string, range: BackfillRange): Promise<void>;
    forgetBackfill(kind: string, unitKey?: string): Promise<void>;
    readBackfillUsage(kind: string, day: string): Promise<number>;
    addBackfillUsage(kind: string, day: string): Promise<number>;
    cacheClear(): Promise<void>;
}

export class SyncMetaRepository extends BaseRepository implements ISyncMetaRepository {
    constructor(
        private readonly syncMetaLocalDataSource: ISyncMetaLocalDataSource,
        contextProvider: DataContextProvider
    ) {
        super(contextProvider);
    }

    public getSyncedAt(kind: string): Promise<number> {
        return this.syncMetaLocalDataSource.getSyncedAt(kind, this.getScope());
    }

    public setSyncedAt(kind: string, syncedAt: number): Promise<void> {
        return this.syncMetaLocalDataSource.setSyncedAt(kind, syncedAt, this.getScope());
    }

    public readBackfillRange(kind: string, unitKey: string): Promise<BackfillRange | null> {
        return this.syncMetaLocalDataSource.readBackfillRange(kind, unitKey, this.getScope());
    }

    public writeBackfillRange(kind: string, unitKey: string, range: BackfillRange): Promise<void> {
        return this.syncMetaLocalDataSource.writeBackfillRange(kind, unitKey, range, this.getScope());
    }

    public forgetBackfill(kind: string, unitKey?: string): Promise<void> {
        return this.syncMetaLocalDataSource.forgetBackfill(kind, unitKey, this.getScope());
    }

    public readBackfillUsage(kind: string, day: string): Promise<number> {
        return this.syncMetaLocalDataSource.readBackfillUsage(kind, day, this.getScope());
    }

    public addBackfillUsage(kind: string, day: string): Promise<number> {
        return this.syncMetaLocalDataSource.addBackfillUsage(kind, day, this.getScope());
    }

    public cacheClear(): Promise<void> {
        return this.syncMetaLocalDataSource.cacheClear(this.getScope());
    }

    private getScope(): LocalDataSourceContextOverride {
        const { cid, uid } = this.getRepositoryContext();
        return { cid, uid };
    }
}
