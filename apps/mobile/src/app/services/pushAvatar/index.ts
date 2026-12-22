import { AppState, NativeModules, Platform } from 'react-native';
import * as RNFS from '@dr.pogodin/react-native-fs';

import { logger } from '@chatic/logger';

import type { ISqliteDatabase } from '@chatic/db-sqlite';

import { PushAvatarStore } from './PushAvatarStore';
import type { PushAvatarFs } from './PushAvatarStore';
import { createPushAvatarSyncRunner, signedInUidsFromVault } from './pushAvatarSync';
import type { PushAvatarProfileRow } from './pushAvatarSync';

export { PushAvatarStore } from './PushAvatarStore';
export { PushAvatarProfileDataSource } from './PushAvatarProfileDataSource';

export const PUSH_AVATAR_APP_GROUP = 'group.io.chatic.dou';
export const PUSH_AVATAR_SYNC_START_DELAY_MS = 5_000;

const appGroupFs = (): PushAvatarFs => {
    let root: Promise<string | null> | null = null;
    return {
        root: () => (root ??= RNFS.pathForGroup(PUSH_AVATAR_APP_GROUP).catch(() => null)),
        exists: path => RNFS.exists(path),
        mkdir: path => RNFS.mkdir(path),
        readBase64: path => RNFS.readFile(path, 'base64'),
        writeBase64: (path, base64) => RNFS.writeFile(path, base64, 'base64'),
        unlink: path => RNFS.unlink(path),
        readDir: async path =>
            (await RNFS.readDir(path)).map(entry => ({
                path: entry.path,
                size: Number(entry.size) || 0,
                mtimeMs: entry.mtime?.getTime() ?? 0,
                isDirectory: entry.isDirectory(),
            })),
        size: async path => {
            if (!(await RNFS.exists(path))) return null;
            return Number((await RNFS.stat(path)).size) || 0;
        },
    };
};

let store: PushAvatarStore | null | undefined;

export const pushAvatarStore = (): PushAvatarStore | null => {
    if (store === undefined) {
        store =
            Platform.OS === 'ios'
                ? new PushAvatarStore(appGroupFs(), {
                      onError: (operation, error) =>
                          logger.warn('STORAGE', `Push avatar ${operation} failed`, {
                              data: { error: error instanceof Error ? error.name : typeof error },
                          }),
                  })
                : null;
    }
    return store;
};

export const clearPushAvatars = (): void => {
    void pushAvatarStore()?.clear();
    if (Platform.OS === 'android') {
        void NativeModules.PushConversations?.clear?.().catch((error: unknown) => {
            logger.warn('STORAGE', 'Push conversations clear failed', {
                data: { error: error instanceof Error ? error.name : typeof error },
            });
        });
    }
};

export interface PushAvatarSyncSources {
    vaultValues: () => Promise<Record<string, string> | null>;
    engineUids: () => readonly string[] | null;
    database: () => ISqliteDatabase;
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

export const startPushAvatarSync = (sources: PushAvatarSyncSources): void => {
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
