import type { CacheMetaView } from '@chatic/bridge-messages';

import { RELAY_CLOUD_ID } from '@chatic/data-model';
import type { DataContext } from '@chatic/data-model';
import type { ScopedCacheStorage } from '../ports';

export const CHAT_BACKFILL_KIND = 'chat';

export interface BackfillRange {
    low: number;
    high: number;
}

export interface BackfillMarks {
    readRange(kind: string, unitKey: string, context: DataContext): Promise<BackfillRange | null>;
    writeRange(kind: string, unitKey: string, range: BackfillRange, context: DataContext): Promise<void>;
    forget(kind: string, unitKey: string | undefined, context: DataContext): Promise<void>;
    readUsage(kind: string, day: string, context: DataContext): Promise<number>;
    addUsage(kind: string, day: string, context: DataContext): Promise<number>;
}

const markPrefix = (kind: string): string => `${kind}-backfill:v1:`;

const usagePrefix = (kind: string): string => `${markPrefix(kind)}budget:`;

export const backfillMarkId = (kind: string, unitKey: string): string => `${markPrefix(kind)}${unitKey}`;

export const backfillUsageId = (kind: string, day: string): string => `${usagePrefix(kind)}${day}`;

export const createBackfillMarks = (
    storages: ScopedCacheStorage<'meta'>,
    routingFingerprint?: string,
    marksValidAfter?: () => number
): BackfillMarks => {
    const save = (id: string, fields: BackfillRange, context: DataContext) => {
        const view: CacheMetaView = {
            id,
            cid: context.cid || RELAY_CLOUD_ID,
            uid: context.uid || 'default',
            syncedAt: Date.now(),
            ...fields,
            ...(routingFingerprint ? { routing: routingFingerprint } : {}),
        };
        return storages.forScope(context).save(id, view);
    };

    const idsUnder = async (prefix: string, context: DataContext): Promise<string[]> => {
        const rows = await storages.forScope(context).loadAll();
        return rows.map(row => row.id).filter(id => id.startsWith(prefix));
    };

    const readUsage: BackfillMarks['readUsage'] = async (kind, day, context) => {
        const row = await storages.forScope(context).load(backfillUsageId(kind, day));
        return row?.high ?? 0;
    };

    return {
        async readRange(kind, unitKey, context) {
            const row = await storages.forScope(context).load(backfillMarkId(kind, unitKey));
            if (!row || row.low === undefined || row.high === undefined) return null;
            if (routingFingerprint && row.routing !== routingFingerprint) return null;
            const savedAt = row.__cacheMeta?.lastSyncedAt ?? row.syncedAt ?? 0;
            if (marksValidAfter && savedAt < marksValidAfter()) return null;
            return { low: row.low, high: row.high };
        },
        async writeRange(kind, unitKey, { low, high }, context) {
            await save(backfillMarkId(kind, unitKey), { low, high }, context);
        },
        async forget(kind, unitKey, context) {
            const storage = storages.forScope(context);
            if (unitKey !== undefined) return storage.delete(backfillMarkId(kind, unitKey));
            const usage = usagePrefix(kind);
            const ids = (await idsUnder(markPrefix(kind), context)).filter(id => !id.startsWith(usage));
            if (ids.length) await storage.deleteAll(ids);
        },
        readUsage,
        async addUsage(kind, day, context) {
            const used = (await readUsage(kind, day, context)) + 1;
            await save(backfillUsageId(kind, day), { low: 0, high: used }, context);
            if (used === 1) {
                const past = (await idsUnder(usagePrefix(kind), context)).filter(id => id < backfillUsageId(kind, day));
                if (past.length) await storages.forScope(context).deleteAll(past);
            }
            return used;
        },
    };
};
