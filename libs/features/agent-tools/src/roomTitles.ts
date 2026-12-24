import { RELAY_CLOUD_ID } from '@chatic/runtime';

import { chosenName, peerIdOf } from './roomPeople';

export interface TitledRoom {
    id: string;
    name?: string | null;
    stereo?: string | null;
    memberIds?: string[] | null;
    sid?: string | null;
    $join?: { userId?: string | null; nick?: string | null } | null;
}

interface Named {
    name?: string | null;
    nick?: string | null;
}

export interface NameRepositories {
    profile: {
        cacheRead(id: string): Promise<{ nick?: string | null } | null>;
        refreshItem(id: string): Promise<unknown>;
    };
    user: {
        cacheRead(id: string): Promise<Named | null>;
        refreshList(query: { channelId: string }): Promise<unknown>;
    };
}

export interface NameScope {
    cloudId: string;
    me: string;
    siteId: string | null;
}

export const NAME_WAIT_MS = 3000;
export const NAME_FRESH_MS = 10 * 60_000;
export const NAME_RETRY_MS = 60_000;
const NAME_LOADS = 4;

const PLACELESS = new Set(['', '#', '@account']);

const isPrivate = (room: TitledRoom): boolean => room.stereo === 'dm' || room.stereo === 'self';

const inTurns = async (jobs: Array<() => Promise<void>>): Promise<void> => {
    let next = 0;
    const worker = async (): Promise<void> => {
        for (let job = jobs[next++]; job; job = jobs[next++]) await job();
    };
    await Promise.all(Array.from({ length: NAME_LOADS }, worker));
};

const within = async (work: Promise<unknown>, ms: number): Promise<void> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<void>(resolve => {
        timer = setTimeout(resolve, ms);
    });
    await Promise.race([work, late]);
    clearTimeout(timer);
};

export const createRoomTitles = () => {
    const askAgainAt = new Map<string, number>();
    const loading = new Map<string, { landed: Promise<void>; waitUntil: number }>();

    return async (
        rooms: readonly TitledRoom[],
        { cloudId, me, siteId }: NameScope,
        { profile, user }: NameRepositories
    ): Promise<Map<string, string>> => {
        const isRelay = cloudId === RELAY_CLOUD_ID;
        const keyOf = (room: TitledRoom): string => `${cloudId}|${me}|${siteId ?? ''}|${room.id}`;

        const personOf = (room: TitledRoom): string | undefined => {
            const self = room.$join?.userId || me;
            return room.stereo === 'self' ? self || undefined : peerIdOf(room.memberIds, self);
        };
        const profileIdOf = (room: TitledRoom, person: string): string | undefined => {
            const own = isRelay && room.stereo === 'dm' ? '' : (room.sid ?? '');
            const place = PLACELESS.has(own) ? siteId : own;
            return place ? `${place}@${person}` : undefined;
        };
        const usesCloudName = (room: TitledRoom): boolean => room.stereo === 'dm' && !isRelay;

        const givenName = (room: TitledRoom): string | undefined =>
            usesCloudName(room) ? undefined : chosenName(room.$join?.nick, room.$join?.userId || me);

        const nameOf = async (room: TitledRoom): Promise<string | undefined> => {
            const given = givenName(room);
            if (given) return given;
            const person = personOf(room);
            if (!person) return undefined;
            const profileId = profileIdOf(room, person);
            const inPlace = profileId ? await profile.cacheRead(profileId).catch(() => null) : null;
            const nick = chosenName(inPlace?.nick, person);
            if (nick || !usesCloudName(room)) return nick;
            const inCloud = await user.cacheRead(person).catch(() => null);
            return chosenName(inCloud?.nick, person) ?? chosenName(inCloud?.name, person);
        };

        const load = async (room: TitledRoom): Promise<void> => {
            const person = personOf(room);
            if (!person) return;
            const profileId = profileIdOf(room, person);
            if (profileId) await profile.refreshItem(profileId).catch(() => null);
            const inPlace = profileId ? await profile.cacheRead(profileId).catch(() => null) : null;
            if (usesCloudName(room) && !chosenName(inPlace?.nick, person)) {
                await user.refreshList({ channelId: room.id }).catch(() => null);
            }
            if (!(await nameOf(room))) askAgainAt.set(keyOf(room), Date.now() + NAME_RETRY_MS);
        };

        const titles = new Map<string, string>();
        const read = async (from: readonly TitledRoom[]): Promise<void> => {
            const names = await Promise.all(from.map(nameOf));
            from.forEach((room, index) => {
                const name = names[index];
                if (name) titles.set(room.id, name);
            });
        };
        const asked = rooms.filter(isPrivate);
        await read(asked);

        const start = (from: readonly TitledRoom[]): void => {
            const jobs = from.flatMap(room => {
                const key = keyOf(room);
                if (loading.has(key) || (askAgainAt.get(key) ?? 0) > Date.now()) return [];
                askAgainAt.set(key, Date.now() + NAME_FRESH_MS);
                let done = (): void => undefined;
                const landed = new Promise<void>(resolve => (done = resolve));
                loading.set(key, { landed, waitUntil: Date.now() + NAME_WAIT_MS });
                return [
                    async () => {
                        await load(room);
                        loading.delete(key);
                        done();
                    },
                ];
            });
            void inTurns(jobs);
        };
        const unnamed = asked.filter(room => !titles.has(room.id));
        start(unnamed);
        const waits = unnamed.flatMap(room => loading.get(keyOf(room)) ?? []);
        const wait = Math.max(0, ...waits.map(({ waitUntil }) => waitUntil)) - Date.now();
        if (wait > 0) await within(Promise.all(waits.map(({ landed }) => landed)), wait);
        if (unnamed.length > 0) await read(unnamed);
        start(asked.filter(room => !unnamed.includes(room) && !givenName(room)));
        return titles;
    };
};
