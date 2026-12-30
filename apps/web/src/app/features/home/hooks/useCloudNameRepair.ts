import { useEffect } from 'react';

import { runtime, type DomainCloud } from '@chatic/runtime-react';

import { divergenceReporter } from '../../../runtime/logging/divergenceReporter';
import { isCloudNameHeld } from '../../../utils/cloudNameHold';

type CloudCache = Pick<ReturnType<typeof runtime.data.useRuntimeRepositories>['cloud'], 'cacheRead' | 'cacheWrite'>;

const writeListedName = async (
    cache: CloudCache,
    id: string,
    name: string,
    listReadAt: number
): Promise<string | undefined> => {
    const cached = await cache.cacheRead(id);
    if (!cached || cached.name === name || isCloudNameHeld(id, listReadAt)) return undefined;
    await cache.cacheWrite({ id, cid: cached.cid || id, name, cloudType: cached.cloudType });
    return (await cache.cacheRead(id))?.name;
};

export const useCloudNameRepair = (
    clouds: DomainCloud[],
    cachedNames: Record<string, string>,
    listReadAt: number
): void => {
    const { cloud: cache } = runtime.data.useRuntimeRepositories();

    // ratchet-allow useEffect -- writes the relay's name into the device cache when either side changes
    useEffect(() => {
        for (const { id, name } of clouds) {
            if (!id || !name) continue;
            const staleName = cachedNames[id];
            if (!staleName || staleName === name || isCloudNameHeld(id, listReadAt)) continue;
            void writeListedName(cache, id, name, listReadAt)
                .catch(() => staleName)
                .then(cachedName => {
                    if (isCloudNameHeld(id, listReadAt)) return;
                    divergenceReporter.cloudName({ cid: id, cachedName, catalogName: name });
                });
        }
    }, [cache, clouds, cachedNames, listReadAt]);
};
