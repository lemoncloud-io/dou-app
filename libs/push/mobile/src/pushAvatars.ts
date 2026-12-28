import { AppState, Platform } from 'react-native';

import type { Logger } from '@chatic/logger';
import type { ISqliteDatabase } from '@chatic/db-sqlite';

import { downloadPushAvatar } from './downloadPushAvatar';
import { PushAvatarStore } from './PushAvatarStore';
import type { PushAvatarFs, PushAvatarProfile } from './PushAvatarStore';
import { PushAvatarUploads } from './PushAvatarUploads';
import { createPushAvatarSyncRunner, signedInUidsFromVault } from './pushAvatarSync';
import type { PushAvatarProfileRow } from './pushAvatarSync';

export const PUSH_AVATAR_APP_GROUP = 'group.io.chatic.dou';
export const PUSH_AVATAR_SYNC_START_DELAY_MS = 5_000;
export const PUSH_AVATAR_RECEIVE_DELAY_MS = 3_000;

export interface PushAvatarUploadEngine {
    session: { snapshot: () => { uidByCloud: Readonly<Record<string, string>> } };
    connection: {
        snapshot: () => { verifiedSlots: readonly string[] };
        subscribe: (listener: () => void) => () => void;
    };
    data: {
        cloudRepositories: (cid: string) => {
            chat: { readUpload: (request: { id: string }) => Promise<{ url?: string }> };
        };
    };
}

export interface PushAvatarsOptions {
    logger: Logger;
    deviceFs: () => PushAvatarFs;
    ownsSession: () => boolean;
    uploadEngine: () => PushAvatarUploadEngine | null;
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

const UPLOAD_ROWS = [
    `json_object('sid', json_extract(data, '$.sid'), 'userId', json_extract(data, '$.userId'), 'uploadId', json_extract(data, '$.uploadId')) AS data`,
    ` AND COALESCE(json_extract(data, '$.uploadId'), '') <> ''`,
];

const readProfileRows =
    (database: () => ISqliteDatabase, ownsSession: () => boolean) =>
    async (uids: readonly string[], offset: number, limit: number): Promise<PushAvatarProfileRow[]> => {
        if (Platform.OS === 'android' && !ownsSession()) return [];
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

export const createPushAvatars = ({
    logger,
    deviceFs,
    ownsSession,
    uploadEngine,
    clearConversations,
}: PushAvatarsOptions): PushAvatars => {
    let store: PushAvatarStore | null | undefined;
    let uploads: PushAvatarUploads | null = null;
    let receiving = false;
    let watched: PushAvatarUploadEngine | null = null;

    const receiveSoon = (): void => {
        if (receiving) return;
        receiving = true;
        setTimeout(() => {
            receiving = false;
            pushAvatarUploads()?.pump();
        }, PUSH_AVATAR_RECEIVE_DELAY_MS);
    };

    const pushAvatarStore = (): PushAvatarStore | null => {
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

    const watchedEngine = (): PushAvatarUploadEngine | null => {
        const engine = ownsSession() ? uploadEngine() : null;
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
                const engine = watchedEngine();
                return (
                    !!engine &&
                    engine.session.snapshot().uidByCloud[cid] === uid &&
                    engine.connection.snapshot().verifiedSlots.includes(cid)
                );
            },
            read: async (cid, uploadId) =>
                (await watchedEngine()?.data.cloudRepositories(cid).chat.readUpload({ id: uploadId }))?.url,
            download: downloadPushAvatar,
            isForeground: () => AppState.currentState === 'active',
        });
        return uploads;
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
                profileRows: readProfileRows(sources.database, ownsSession),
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

    return { store: pushAvatarStore, clear, startSync };
};
