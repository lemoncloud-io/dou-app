import { Platform } from 'react-native';
import * as RNFS from '@dr.pogodin/react-native-fs';

import { logger } from '@chatic/logger';

import { PushAvatarStore } from './PushAvatarStore';
import type { PushAvatarFs } from './PushAvatarStore';

export { PushAvatarStore } from './PushAvatarStore';
export { PushAvatarProfileDataSource } from './PushAvatarProfileDataSource';

export const PUSH_AVATAR_APP_GROUP = 'group.io.chatic.dou';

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
};
