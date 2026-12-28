import { AppState, NativeModules, Platform } from 'react-native';
import * as RNFS from '@dr.pogodin/react-native-fs';

import { logger } from '@chatic/logger';

import type { ISqliteDatabase } from '@chatic/db-sqlite';
import type { RuntimeEngine } from '@chatic/runtime-mobile';

import { launchSessionOwner } from '../runtime/launchSessionOwner';
import type * as NativeRuntimeModule from '../runtime/nativeRuntime';
import { downloadPushAvatar } from './downloadPushAvatar';
import { PushAvatarStore } from './PushAvatarStore';
import type { PushAvatarFs, PushAvatarProfile } from './PushAvatarStore';
import { PushAvatarUploads } from './PushAvatarUploads';
import { createPushAvatarSyncRunner, signedInUidsFromVault } from './pushAvatarSync';
import type { PushAvatarProfileRow } from './pushAvatarSync';

export { PushAvatarStore } from './PushAvatarStore';
export { PushAvatarProfileDataSource } from './PushAvatarProfileDataSource';

export const PUSH_AVATAR_APP_GROUP = 'group.io.chatic.dou';
export const PUSH_AVATAR_SYNC_START_DELAY_MS = 5_000;
export const PUSH_AVATAR_RECEIVE_DELAY_MS = 3_000;

const pushAvatarRoot = (): Promise<string | null> =>
    Platform.OS === 'ios'
        ? RNFS.pathForGroup(PUSH_AVATAR_APP_GROUP).catch(() => null)
        : Promise.resolve(RNFS.DocumentDirectoryPath.replace(/\/files\/?$/, '/no_backup'));

const deviceFs = (): PushAvatarFs => {
    let root: Promise<string | null> | null = null;
    return {
        root: () => (root ??= pushAvatarRoot()),
        exists: path => RNFS.exists(path),
        mkdir: path => RNFS.mkdir(path),
        readBase64: path => RNFS.readFile(path, 'base64'),
        writeBase64: (path, base64) => RNFS.writeFile(path, base64, 'base64'),
        readText: path => RNFS.readFile(path, 'utf8'),
        writeText: (path, text) => RNFS.writeFile(path, text, 'utf8'),
        move: (from, to) => RNFS.moveFile(from, to),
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
let uploads: PushAvatarUploads | null = null;

let receiving = false;

const receiveSoon = (): void => {
    if (receiving) return;
    receiving = true;
    setTimeout(() => {
        receiving = false;
        pushAvatarUploads()?.pump();
    }, PUSH_AVATAR_RECEIVE_DELAY_MS);
};

export const pushAvatarStore = (): PushAvatarStore | null => {
    if (store === undefined) {
        store =
            Platform.OS === 'ios' || Platform.OS === 'android'
                ? new PushAvatarStore(deviceFs(), {
                      keepsThumbnails: Platform.OS === 'ios',
                      onWanted: receiveSoon,
                      onError: (operation, error) =>
                          logger.warn('STORAGE', `Push avatar ${operation} failed`, {
                              data: { error: error instanceof Error ? error.name : typeof error },
                          }),
                  })
                : null;
    }
    return store;
};

let watched: RuntimeEngine | null = null;

const uploadEngine = (): RuntimeEngine | null => {
    if (launchSessionOwner() !== 'native') return null;
    const { nativeRuntimeHost } = require('../runtime/nativeRuntime') as typeof NativeRuntimeModule;
    const engine = nativeRuntimeHost.engine();
    if (engine && engine !== watched) {
        watched = engine;
        engine.connection.subscribe(() => uploads?.pump());
    }
    return engine;
};

const pushAvatarUploads = (): PushAvatarUploads | null => {
    const store = pushAvatarStore();
    if (!store) return null;
    uploads ??= new PushAvatarUploads({
        store,
        canRead: (cid, uid) => {
            const engine = uploadEngine();
            return (
                !!engine &&
                engine.session.snapshot().uidByCloud[cid] === uid &&
                engine.connection.snapshot().verifiedSlots.includes(cid)
            );
        },
        read: async (cid, uploadId) =>
            (await uploadEngine()?.data.cloudRepositories(cid).chat.readUpload({ id: uploadId }))?.url,
        download: downloadPushAvatar,
        isForeground: () => AppState.currentState === 'active',
    });
    return uploads;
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

const UPLOAD_ROWS = [
    `json_object('sid', json_extract(data, '$.sid'), 'userId', json_extract(data, '$.userId'), 'uploadId', json_extract(data, '$.uploadId')) AS data`,
    ` AND COALESCE(json_extract(data, '$.uploadId'), '') <> ''`,
];

const readProfileRows =
    (database: () => ISqliteDatabase) =>
    async (uids: readonly string[], offset: number, limit: number): Promise<PushAvatarProfileRow[]> => {
        if (Platform.OS === 'android' && launchSessionOwner() !== 'native') return [];
        const marks = uids.map(() => '?').join(', ');
        const [columns, filter] = Platform.OS === 'android' ? UPLOAD_ROWS : ['data', ''];
        const result = await database().execute(
            `SELECT cid, uid, ${columns} FROM profiles WHERE uid IN (${marks})${filter} ORDER BY rowid LIMIT ? OFFSET ?`,
            [...uids, limit, offset]
        );
        return (result.rows ?? []).flatMap(row => {
            const { cid, uid, data } = row as { cid?: unknown; uid?: unknown; data?: unknown };
            if (typeof cid !== 'string' || typeof uid !== 'string' || typeof data !== 'string') return [];
            try {
                const { sid, userId, thumbnail, uploadId } = JSON.parse(data) as PushAvatarProfile;
                return [{ cid, uid, profile: { sid, userId, thumbnail, uploadId } }];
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
    const syncAndReceive = () => void run().then(() => pushAvatarUploads()?.retry());
    setTimeout(syncAndReceive, PUSH_AVATAR_SYNC_START_DELAY_MS);
    AppState.addEventListener('change', state => {
        if (state === 'active') syncAndReceive();
    });
};
