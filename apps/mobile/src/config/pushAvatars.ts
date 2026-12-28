import { NativeModules } from 'react-native';
import * as RNFS from '@dr.pogodin/react-native-fs';

import { logger } from '@chatic/logger';
import { createPushAvatars } from '@chatic/push-mobile';
import type { PushAvatarFs } from '@chatic/push-mobile';

const appGroupFs = (appGroup: string): PushAvatarFs => {
    let root: Promise<string | null> | null = null;
    return {
        root: () => (root ??= RNFS.pathForGroup(appGroup).catch(() => null)),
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

export const pushAvatars = createPushAvatars({
    logger,
    appGroupFs,
    clearConversations: () => NativeModules.PushConversations?.clear?.(),
});

export const clearPushAvatars = (): void => pushAvatars.clear();
