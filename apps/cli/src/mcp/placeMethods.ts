import { AgentToolError } from '@chatic/agent-tools';

import { NotYourCloudError, enterCloud, listClouds } from '../clouds';
import { enterSite } from '../sites';
import type { RpcMethod } from './server';

export interface PlaceMethodOptions {
    busy: () => boolean;
}

const idOf = (params: unknown, key: 'cloudId' | 'siteId'): string => {
    const value = (params as Record<string, unknown> | null | undefined)?.[key];
    if (typeof value !== 'string' || !value) throw new AgentToolError('bad_params', `${key} must be a string`);
    return value;
};

const notWhileAsking = (busy: () => boolean): void => {
    if (busy()) throw new AgentToolError('busy', 'busy');
};

export const placeMethods = ({ busy }: PlaceMethodOptions): Record<string, RpcMethod> => ({
    'dou/clouds': async () => listClouds({ withRelay: true }),
    'dou/cloud/switch': async params => {
        const cloudId = idOf(params, 'cloudId');
        notWhileAsking(busy);
        try {
            await enterCloud(cloudId);
        } catch (error) {
            if (error instanceof NotYourCloudError) throw new AgentToolError('not_found', error.message);
            throw error;
        }
        return { cloudId };
    },
    'dou/site/switch': async params => {
        const siteId = idOf(params, 'siteId');
        notWhileAsking(busy);
        await enterSite(siteId);
        return { siteId };
    },
});
