import { deviceStore } from '../../../storage';

const PREFIX = 'dou.miniAppMeta.';

export const forgetMiniAppMeta = (): void => {
    for (const key of deviceStore.keys()) {
        if (key.startsWith(PREFIX)) deviceStore.remove(key);
    }
};
