import { useEffect } from 'react';

const busy = new Set<symbol>();
const openRooms = new Map<string, number>();
const listeners = new Set<() => void>();

const roomKeyOf = (cid: string, channelId: string): string => `${cid}|${channelId}`;

const changed = (): void => [...listeners].forEach(listener => listener());

export const beginUserFeedActivity = (): (() => void) => {
    const token = Symbol('user-feed-activity');
    busy.add(token);
    changed();
    return () => {
        if (busy.delete(token)) changed();
    };
};

const openRoom = (cid: string, channelId: string): (() => void) => {
    const key = roomKeyOf(cid, channelId);
    openRooms.set(key, (openRooms.get(key) ?? 0) + 1);
    return () => {
        const left = (openRooms.get(key) ?? 1) - 1;
        if (left > 0) openRooms.set(key, left);
        else openRooms.delete(key);
    };
};

export const userFeedActivity = {
    isBusy: (): boolean => busy.size > 0,
    isRoomOpen: (cid: string, channelId: string): boolean => openRooms.has(roomKeyOf(cid, channelId)),
    subscribe: (listener: () => void): (() => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    },
};

export const useAnnounceUserFeed = (cid: string, channelId: string, isLoading: boolean): void => {
    // ratchet-allow useEffect -- tells the backfill which room is open for as long as the feed is mounted
    useEffect(() => (channelId ? openRoom(cid, channelId) : undefined), [cid, channelId]);
    const isBusy = !!channelId && isLoading;
    // ratchet-allow useEffect -- tells the backfill to hold while this feed waits for rows
    useEffect(() => (isBusy ? beginUserFeedActivity() : undefined), [isBusy]);
};
