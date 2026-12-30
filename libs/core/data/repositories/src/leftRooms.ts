import { RELAY_CLOUD_ID, type DomainChannel } from '@chatic/data-model';

import type { DataContext } from './types';

const versionsAtLeave = new Map<string, number>();

const keyOf = ({ cid, uid }: DataContext, channelId: string): string =>
    `${cid || RELAY_CLOUD_ID}|${uid || ''}|${channelId}`;

export const holdLeavingRoom = (context: DataContext, channelId: string): void => {
    versionsAtLeave.set(keyOf(context, channelId), Number.POSITIVE_INFINITY);
};

export const rememberLeftRoom = (context: DataContext, channelId: string, updatedAt: number | undefined): void => {
    if (typeof updatedAt === 'number') versionsAtLeave.set(keyOf(context, channelId), updatedAt);
    else forgetLeftRoom(context, channelId);
};

export const forgetLeftRoom = (context: DataContext, channelId: string): void => {
    versionsAtLeave.delete(keyOf(context, channelId));
};

export const predatesLeave = (context: DataContext, { id, updatedAt }: Partial<DomainChannel>): boolean => {
    const version = id ? versionsAtLeave.get(keyOf(context, id)) : undefined;
    if (version === undefined) return false;
    return version === Number.POSITIVE_INFINITY || (typeof updatedAt === 'number' && updatedAt <= version);
};
