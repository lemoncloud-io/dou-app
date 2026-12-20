import { logger } from '@chatic/logger';
import { RELAY_CLOUD_ID } from '@chatic/data-model';
import { cloudStore, getUidInCloud } from '@chatic/session';

import { httpErrorReason, httpErrorStatus } from './utils/httpError';

export const DELEGATE_REFUSAL_RETRY_MS = 24 * 60 * 60_000;

const CLOUD_REFUSAL =
    /no permission on cloud|cloud\[[^\]]*\] is not (approved|available)|\bpairing\b|\bapprover\b|\bmember (leaved|banned)\b/;
const CLOUD_GONE = /cloud\[[^\]]*\] not found/;

export const isCloudRefusal = (error: unknown): boolean => {
    const status = httpErrorStatus(error);
    if (status === 403) return CLOUD_REFUSAL.test(httpErrorReason(error));
    if (status === 404) return CLOUD_GONE.test(httpErrorReason(error));
    return false;
};

export const delegateRefusedUntil = (cloudId: string, now: number = Date.now()): number | null => {
    const refusal = cloudStore.getDelegateRefusal(cloudId);
    if (!refusal) return null;
    const relayUserId = getUidInCloud(RELAY_CLOUD_ID);
    if (!relayUserId) return null;
    const age = now - refusal.at;
    if (refusal.relayUserId !== relayUserId || age < 0 || age >= DELEGATE_REFUSAL_RETRY_MS) {
        cloudStore.dropDelegateRefusal(cloudId);
        return null;
    }
    return refusal.at + DELEGATE_REFUSAL_RETRY_MS;
};

export const isDelegateRefused = (cloudId: string, now: number = Date.now()): boolean =>
    delegateRefusedUntil(cloudId, now) != null;

export const withDelegateRefusal = async <T>(cloudId: string, call: () => Promise<T>): Promise<T> => {
    const relayUserId = getUidInCloud(RELAY_CLOUD_ID);
    try {
        const result = await call();
        cloudStore.dropDelegateRefusal(cloudId);
        return result;
    } catch (error) {
        if (relayUserId && isCloudRefusal(error)) {
            cloudStore.setDelegateRefusal(cloudId, { relayUserId, at: Date.now() });
            logger.warn('session.delegate_refused', 'the relay refused to delegate this cloud', {
                data: { cloudId, retryInMs: DELEGATE_REFUSAL_RETRY_MS },
            });
        }
        throw error;
    }
};
