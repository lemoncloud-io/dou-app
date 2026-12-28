import { keyValueStoreOn, setSecretLogoutPending } from '@chatic/runtime-mobile';

import { clearPushAvatars } from '../../../config/pushAvatars';
import { openRuntimeStorageFiles } from './runtimeStorageFiles';

export const recordPageVaultClear = (ok: boolean): void => {
    if (ok) clearPushAvatars();
    setSecretLogoutPending(keyValueStoreOn(openRuntimeStorageFiles().plain), !ok);
};
