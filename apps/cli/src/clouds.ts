import { RELAY_CLOUD_ID, readSession, sessionCommands, waitForCloudSocket } from '@chatic/runtime/api';
import { getRepositories } from '@chatic/runtime/engine';

import { cloudNameOf } from './cloudNames';
import { CLOUD_SOCKET_TIMEOUT_MS } from './sites';

export type CloudKind = 'relay' | 'cloud';

export interface CloudRow {
    cloudId: string;
    name: string | null;
    kind: CloudKind;
}

export interface CloudList {
    active: string | null;
    clouds: CloudRow[];
}

export interface ListCloudsOptions {
    withRelay?: boolean;
}

export class NotYourCloudError extends Error {
    constructor(readonly cloudId: string) {
        super(
            `${cloudId} is not one of your clouds. A device paired for one cloud enters only that cloud; pair again for another.`
        );
        this.name = 'NotYourCloudError';
    }
}

const accountCatalog = async (): Promise<unknown[]> => {
    try {
        return (await getRepositories().cloud.fetchCloudCatalog({ limit: -1 })).list;
    } catch {
        return [];
    }
};

export const listClouds = async ({ withRelay = false }: ListCloudsOptions = {}): Promise<CloudList> => {
    const { pairing } = readSession();
    const rows = new Map<string, string | null>();
    pairing.cloudIds.forEach(cloudId => rows.set(cloudId, pairing.cloudNames[cloudId] ?? null));
    (await accountCatalog()).forEach(cloud => {
        const { id, name } = cloud as { id?: unknown; name?: unknown };
        if (typeof id === 'string') rows.set(id, typeof name === 'string' ? name : (rows.get(id) ?? null));
    });
    rows.delete(RELAY_CLOUD_ID);
    const server = readSession().context.activeServer;
    const inCloud = server.kind === 'cloud' ? server.cloudId : null;
    if (inCloud && !rows.get(inCloud)) rows.set(inCloud, cloudNameOf(inCloud));
    const clouds: CloudRow[] = [...rows].map(([cloudId, name]) => ({ cloudId, name, kind: 'cloud' }));
    if (!withRelay) return { active: inCloud, clouds };
    return {
        active: inCloud ?? RELAY_CLOUD_ID,
        clouds: [{ cloudId: RELAY_CLOUD_ID, name: null, kind: 'relay' }, ...clouds],
    };
};

export const enterCloud = async (cloudId: string): Promise<void> => {
    const { clouds } = await listClouds({ withRelay: true });
    if (!clouds.some(cloud => cloud.cloudId === cloudId)) throw new NotYourCloudError(cloudId);
    if (cloudId === RELAY_CLOUD_ID) {
        await sessionCommands().logoutCloud();
        return;
    }
    await sessionCommands().switchCloud(cloudId);
    if (!(await waitForCloudSocket(cloudId, CLOUD_SOCKET_TIMEOUT_MS))) {
        throw new Error(`cloud ${cloudId} did not connect`);
    }
};
