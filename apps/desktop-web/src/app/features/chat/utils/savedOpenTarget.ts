import { RELAY_CLOUD_ID } from '@chatic/runtime-react';

export type SavedOpenTarget =
    | { kind: 'switch-cloud'; cloudId: string; placeId: string }
    | { kind: 'here'; placeId: string }
    | { kind: 'unavailable' };

export const savedOpenTarget = (
    item: { cloudId?: string; placeId?: string },
    here: { cloudId: string; placeIds: readonly string[] | null }
): SavedOpenTarget => {
    if (item.cloudId && item.cloudId !== here.cloudId) {
        const placeId = item.cloudId === RELAY_CLOUD_ID ? '' : (item.placeId ?? '');
        return { kind: 'switch-cloud', cloudId: item.cloudId, placeId };
    }
    if (here.cloudId === RELAY_CLOUD_ID && item.cloudId === RELAY_CLOUD_ID) return { kind: 'here', placeId: '' };
    const placeId = item.placeId ?? '';
    if (placeId && here.placeIds && !here.placeIds.includes(placeId)) return { kind: 'unavailable' };
    return { kind: 'here', placeId };
};
