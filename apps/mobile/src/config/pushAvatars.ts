import { NativeModules, Platform } from 'react-native';
import * as RNFS from '@dr.pogodin/react-native-fs';

import { logger } from '@chatic/logger';
import { createPushAvatars, PUSH_AVATAR_APP_GROUP } from '@chatic/push-mobile';
import type { PushAvatarFs } from '@chatic/push-mobile';

import { launchSessionOwner } from '../app/services/runtime/launchSessionOwner';
import type * as NativeRuntimeModule from '../app/services/runtime/nativeRuntime';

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

export const pushAvatars = createPushAvatars({
    logger,
    deviceFs,
    ownsSession: () => launchSessionOwner() === 'native',
    uploadEngine: () =>
        (require('../app/services/runtime/nativeRuntime') as typeof NativeRuntimeModule).nativeRuntimeHost.engine(),
    clearConversations: () => NativeModules.PushConversations?.clear?.(),
});

export const clearPushAvatars = (): void => pushAvatars.clear();
