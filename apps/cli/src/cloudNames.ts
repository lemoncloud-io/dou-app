import {
    RELAY_SLOT,
    readConnection,
    readSession,
    subscribeConnection,
    subscribeSession,
    syncPairedCloudName,
} from '@chatic/runtime/api';
import { getRepositories } from '@chatic/runtime/engine';

export const CLOUD_NAME_RETRY_MS = 60_000;

const learned = new Map<string, string>();

export const cloudNameOf = (cloudId: string): string | null =>
    readSession().pairing?.cloudNames?.[cloudId]?.trim() || learned.get(cloudId) || null;

const learn = async (cloudId: string): Promise<void> => {
    if (readSession().pairing?.cloudIds?.includes(cloudId)) return syncPairedCloudName(cloudId);
    try {
        const { name } = await getRepositories().cloud.getCloud({ id: cloudId }, { cache: false });
        if (name?.trim()) learned.set(cloudId, name.trim());
    } catch {
        return;
    }
};

export const startCloudNames = (): (() => void) => {
    let asked: string | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const ask = async (cloudId: string): Promise<void> => {
        await learn(cloudId);
        if (cloudId !== asked || cloudNameOf(cloudId)) return;
        clearTimeout(retry);
        retry = setTimeout(() => void learn(cloudId), CLOUD_NAME_RETRY_MS);
    };
    const pass = (): void => {
        const { activeServer } = readSession().context;
        const { active, verifiedSlots } = readConnection();
        const isReady = active.isVerified && verifiedSlots.includes(RELAY_SLOT);
        const cloudId = activeServer.kind === 'cloud' && isReady ? activeServer.cloudId : null;
        if (cloudId === asked) return;
        asked = cloudId;
        clearTimeout(retry);
        if (cloudId) void ask(cloudId);
    };
    const stops = [subscribeSession(pass), subscribeConnection(pass)];
    pass();
    return () => {
        asked = null;
        clearTimeout(retry);
        stops.forEach(stop => stop());
    };
};
