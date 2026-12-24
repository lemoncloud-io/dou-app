import { AppState, Platform } from 'react-native';

import type { Logger } from '@chatic/logger';
import type { ISqliteDatabase } from '@chatic/db-sqlite';

import { PushAvatarStore } from './PushAvatarStore';
import type { PushAvatarFs } from './PushAvatarStore';
import { createPushAvatarSyncRunner, signedInUidsFromVault } from './pushAvatarSync';
import type { PushAvatarProfileRow } from './pushAvatarSync';

export const PUSH_AVATAR_APP_GROUP = 'group.io.chatic.dou';
export const PUSH_AVATAR_SYNC_START_DELAY_MS = 5_000;

export interface PushAvatarsOptions {
    logger: Logger;
    appGroupFs: (appGroup: string) => PushAvatarFs;
    clearConversations: () => Promise<void> | undefined;
}

export interface PushAvatarSyncSources {
    vaultValues: () => Promise<Record<string, string> | null>;
    engineUids: () => readonly string[] | null;
    database: () => ISqliteDatabase;
}

export interface PushAvatars {
    store: () => PushAvatarStore | null;
    clear: () => void;
    startSync: (sources: PushAvatarSyncSources) => void;
}

const readProfileRows =
    (database: () => ISqliteDatabase) =>
    async (uids: readonly string[], offset: number, limit: number): Promise<PushAvatarProfileRow[]> => {
        const marks = uids.map(() => '?').join(', ');
        const result = await database().execute(
            `SELECT cid, uid, data FROM profiles WHERE uid IN (${marks}) ORDER BY rowid LIMIT ? OFFSET ?`,
            [...uids, limit, offset]
        );
        return (result.rows ?? []).flatMap(row => {
            const { cid, uid, data } = row as { cid?: unknown; uid?: unknown; data?: unknown };
            if (typeof cid !== 'string' || typeof uid !== 'string' || typeof data !== 'string') return [];
            try {
                const profile = JSON.parse(data) as { sid?: string; userId?: string; thumbnail?: string };
                return [
                    { cid, uid, profile: { sid: profile.sid, userId: profile.userId, thumbnail: profile.thumbnail } },
                ];
            } catch {
                return [];
            }
        });
    };

export const createPushAvatars = ({ logger, appGroupFs, clearConversations }: PushAvatarsOptions): PushAvatars => {
    let store: PushAvatarStore | null | undefined;

    const pushAvatarStore = (): PushAvatarStore | null => {
        if (store === undefined) {
            store =
                Platform.OS === 'ios'
                    ? new PushAvatarStore(appGroupFs(PUSH_AVATAR_APP_GROUP), {
                          onError: (operation, error) =>
                              logger.warn('STORAGE', `Push avatar ${operation} failed`, {
                                  data: { error: error instanceof Error ? error.name : typeof error },
                              }),
                      })
                    : null;
        }
        return store;
    };

    const clear = (): void => {
        void pushAvatarStore()?.clear();
        if (Platform.OS === 'android') {
            void clearConversations()?.catch((error: unknown) => {
                logger.warn('STORAGE', 'Push conversations clear failed', {
                    data: { error: error instanceof Error ? error.name : typeof error },
                });
            });
        }
    };

    const startSync = (sources: PushAvatarSyncSources): void => {
        const store = pushAvatarStore();
        if (!store) return;
        const run = createPushAvatarSyncRunner(
            () => ({
                store,
                signedInUids: async () => {
                    const values = await sources.vaultValues();
                    const engineUids = sources.engineUids();
                    if (!values || !engineUids) return null;
                    return new Set([...signedInUidsFromVault(values), ...engineUids]);
                },
                profileRows: readProfileRows(sources.database),
            }),
            error =>
                logger.warn('STORAGE', 'Push avatar sync failed', {
                    data: { error: error instanceof Error ? error.name : typeof error },
                })
        );
        setTimeout(() => void run(), PUSH_AVATAR_SYNC_START_DELAY_MS);
        AppState.addEventListener('change', state => {
            if (state === 'active') void run();
        });
    };

    return { store: pushAvatarStore, clear, startSync };
};
