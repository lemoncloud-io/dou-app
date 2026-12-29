import { RELAY_CLOUD_ID, type DomainChannel } from '@chatic/data-model';

import type { DataContext } from './types';

export const JOIN_ANSWER_MARGIN_MS = 10_000;

export const dropsDepartedMembers = (channel: Pick<DomainChannel, 'stereo'> | null | undefined): boolean =>
    !!channel && channel.stereo !== 'dm';

const revisions = new Map<string, number>();

const roomKey = (context: DataContext, channelId: string): string => `${context.cid || RELAY_CLOUD_ID}|${channelId}`;

export const roomRevisionOf = (context: DataContext, channelId: string): number =>
    revisions.get(roomKey(context, channelId)) ?? 0;

export const noteRoomChange = (context: DataContext, channelId: string): void => {
    revisions.set(roomKey(context, channelId), roomRevisionOf(context, channelId) + 1);
};
