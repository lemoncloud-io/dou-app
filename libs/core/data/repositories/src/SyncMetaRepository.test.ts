import { SyncMetaRepository } from './SyncMetaRepository';
import { DataContextHolder } from './types';

import { SyncMetaLocalDataSource, type ISyncMetaLocalDataSource } from '@chatic/data-local';
import { createPartitionedMemoryStorage } from '@chatic/data-local/testing';

describe('SyncMetaRepository', () => {
    let localDataSource: jest.Mocked<ISyncMetaLocalDataSource>;
    let repository: SyncMetaRepository;

    beforeEach(() => {
        localDataSource = {
            getSyncedAt: jest.fn(),
            setSyncedAt: jest.fn(),
            readBackfillRange: jest.fn(),
            writeBackfillRange: jest.fn(),
            forgetBackfill: jest.fn(),
            readBackfillUsage: jest.fn(),
            addBackfillUsage: jest.fn(),
            cacheClear: jest.fn(),
        };
        repository = new SyncMetaRepository(localDataSource, new DataContextHolder({ cid: 'cloud-a', uid: 'user-1' }));
    });

    it('getSyncedAt — passes the kind through and returns the stored cursor', async () => {
        localDataSource.getSyncedAt.mockResolvedValue(1_700_000_000_000);

        await expect(repository.getSyncedAt('channel-sync:cloud-a')).resolves.toBe(1_700_000_000_000);
        expect(localDataSource.getSyncedAt).toHaveBeenCalledWith('channel-sync:cloud-a', expect.anything());
    });

    it('getSyncedAt — a retired cursor reads as 0 and stays 0', async () => {
        localDataSource.getSyncedAt.mockResolvedValue(0);

        await expect(repository.getSyncedAt('channel-sync:cloud-a')).resolves.toBe(0);
    });

    it('setSyncedAt — writes the cursor with both arguments untouched', async () => {
        localDataSource.setSyncedAt.mockResolvedValue(undefined);

        await repository.setSyncedAt('channel-sync:cloud-a', 42);

        expect(localDataSource.setSyncedAt).toHaveBeenCalledWith('channel-sync:cloud-a', 42, expect.anything());
    });

    it('hands the cache its own cloud and uid, not whichever the cache would pick', async () => {
        localDataSource.getSyncedAt.mockResolvedValue(7);
        localDataSource.setSyncedAt.mockResolvedValue(undefined);

        await repository.getSyncedAt('channel-sync:cloud-a');
        await repository.setSyncedAt('channel-sync:cloud-a', 7);

        expect(localDataSource.getSyncedAt).toHaveBeenCalledWith('channel-sync:cloud-a', {
            cid: 'cloud-a',
            uid: 'user-1',
        });
        expect(localDataSource.setSyncedAt).toHaveBeenCalledWith('channel-sync:cloud-a', 7, {
            cid: 'cloud-a',
            uid: 'user-1',
        });
    });

    it("a graph for one cloud keeps its cursor in that cloud's partition while another is selected", async () => {
        const metas = createPartitionedMemoryStorage('meta');
        const selectedB = new DataContextHolder({ cid: 'cloud-b', uid: 'user-b' });
        const shared = new SyncMetaLocalDataSource(selectedB, metas);
        const graphA = new SyncMetaRepository(shared, new DataContextHolder({ cid: 'cloud-a', uid: 'user-a' }));
        const graphB = new SyncMetaRepository(shared, selectedB);

        await graphA.setSyncedAt('channel-sync:cloud-a', 42);

        const partitionA = metas.forScope({ cid: 'cloud-a', uid: 'user-a' });
        const partitionB = metas.forScope({ cid: 'cloud-b', uid: 'user-b' });
        await expect(partitionA.load('channel-sync:cloud-a')).resolves.toEqual(
            expect.objectContaining({ cid: 'cloud-a', uid: 'user-a', syncedAt: 42 })
        );
        await expect(partitionB.load('channel-sync:cloud-a')).resolves.toBeNull();

        const now = Date.now();
        await partitionA.save('channel-sync:cloud-a', {
            id: 'channel-sync:cloud-a',
            syncedAt: 42,
            __cacheMeta: { lastSyncedAt: now, expiresAt: now + 60_000 },
        } as never);
        await expect(graphA.getSyncedAt('channel-sync:cloud-a')).resolves.toBe(42);
        await expect(graphB.getSyncedAt('channel-sync:cloud-a')).resolves.toBe(0);
    });

    it("keeps the backfill marks in its own graph's partition", async () => {
        const metas = createPartitionedMemoryStorage('meta');
        const selectedB = new DataContextHolder({ cid: 'cloud-b', uid: 'user-b' });
        const shared = new SyncMetaLocalDataSource(selectedB, metas);
        const graphA = new SyncMetaRepository(shared, new DataContextHolder({ cid: 'cloud-a', uid: 'user-a' }));
        const graphB = new SyncMetaRepository(shared, selectedB);

        await graphA.writeBackfillRange('chat', 'ch-1', { low: 5, high: 9 });
        await graphA.addBackfillUsage('chat', '2026-12-22');

        await expect(graphA.readBackfillRange('chat', 'ch-1')).resolves.toEqual({ low: 5, high: 9 });
        await expect(graphA.readBackfillUsage('chat', '2026-12-22')).resolves.toBe(1);
        await expect(graphB.readBackfillRange('chat', 'ch-1')).resolves.toBeNull();
        await expect(graphB.readBackfillUsage('chat', '2026-12-22')).resolves.toBe(0);

        await graphA.forgetBackfill('chat', 'ch-1');
        await expect(graphA.readBackfillRange('chat', 'ch-1')).resolves.toBeNull();
    });

    it("cacheClear — clears its own graph's partition, not the selected one", async () => {
        localDataSource.cacheClear.mockResolvedValue(undefined);

        await repository.cacheClear();

        expect(localDataSource.cacheClear).toHaveBeenCalledWith({ cid: 'cloud-a', uid: 'user-1' });
    });

    it('lets a cache failure surface — a swallowed read would claim "already synced"', async () => {
        const error = new Error('cache unavailable');
        localDataSource.getSyncedAt.mockRejectedValue(error);

        await expect(repository.getSyncedAt('channel-sync:cloud-a')).rejects.toBe(error);
    });

    it('dispose() is inert — it holds nothing to release', () => {
        expect(() => repository.dispose()).not.toThrow();
    });
});
