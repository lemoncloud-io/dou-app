import { ALL_ROOMS, TIERS, roomCount } from '@chatic/agent-tools';
import type { Settings, Tier } from '@chatic/agent-tools';

import type { CommandContext } from '../cli';
import { readRawSettings, sessionPlace, widens, writeSettingsFile } from '../settings/settingsFile';

const MAX_ROOMS = 500;
const MAX_ROOM_ID = 200;
const MAX_PER_MINUTE = 600;
const MAX_PER_HOUR = 10_000;

export interface RoomsOptions {
    tier?: string;
    allow?: string;
    write?: string;
    push?: string;
    perMinute?: string;
    perHour?: string;
}

const isTier = (value: string): value is Tier => TIERS.some(tier => tier === value);

const roomList = (text: string): string[] => [
    ...new Set(
        text
            .split(',')
            .map(room => room.trim())
            .filter(Boolean)
    ),
];

const limit = (text: string | undefined, max: number, name: string): number | undefined => {
    if (text === undefined) return undefined;
    const value = Number(text);
    if (!Number.isInteger(value) || value < 1 || value > max) {
        throw new Error(`${name} must be a whole number from 1 to ${max}`);
    }
    return value;
};

const changed = (options: RoomsOptions | undefined): options is RoomsOptions =>
    options !== undefined && Object.values(options).some(value => value !== undefined);

export const nextSettings = (before: Settings, options: RoomsOptions, place = sessionPlace()): Settings => {
    const after: Settings = { ...before, rateLimit: { ...before.rateLimit } };
    if (options.tier !== undefined) {
        if (!isTier(options.tier)) throw new Error(`tier must be one of ${TIERS.join(', ')}`);
        after.tier = options.tier;
    }
    if (options.allow !== undefined) {
        after.allowRooms = roomList(options.allow);
        const scope = {
            ...(place.cloudId ? { cloudId: place.cloudId } : {}),
            ...(place.siteId ? { siteId: place.siteId } : {}),
        };
        if (after.allowRooms.includes(ALL_ROOMS)) delete after.scope;
        else after.scope = scope;
        if (after.writeRooms && !after.allowRooms.includes(ALL_ROOMS)) {
            after.writeRooms = after.writeRooms.filter(room => after.allowRooms.includes(room));
        }
        if (after.pushRooms && !after.allowRooms.includes(ALL_ROOMS)) {
            after.pushRooms = after.pushRooms.filter(room => after.allowRooms.includes(room));
        }
    }
    if (options.write !== undefined) after.writeRooms = roomList(options.write);
    if (options.push !== undefined) after.pushRooms = roomList(options.push);
    const pushed = after.pushRooms ?? [];
    if (after.allowRooms.length > MAX_ROOMS || pushed.length > MAX_ROOMS) {
        throw new Error(`at most ${MAX_ROOMS} rooms may be listed`);
    }
    if ([...after.allowRooms, ...pushed].some(room => room.length > MAX_ROOM_ID)) {
        throw new Error('a room id is too long');
    }
    const readsAll = after.allowRooms.includes(ALL_ROOMS);
    const outside = readsAll ? [] : (after.writeRooms ?? []).filter(room => !after.allowRooms.includes(room));
    if (outside.length > 0) throw new Error(`write rooms must also be allowed: ${outside.join(', ')}`);
    after.rateLimit.perMinute = limit(options.perMinute, MAX_PER_MINUTE, '--per-minute') ?? after.rateLimit.perMinute;
    after.rateLimit.perHour = limit(options.perHour, MAX_PER_HOUR, '--per-hour') ?? after.rateLimit.perHour;
    if (after.rateLimit.perHour < after.rateLimit.perMinute) {
        throw new Error('--per-hour must not be below --per-minute');
    }
    return after;
};

const summary = (settings: Settings): string => {
    const writes =
        settings.tier === 'write' || settings.tier === 'full' ? (settings.writeRooms ?? settings.allowRooms) : [];
    return `tier ${settings.tier}, read ${roomCount(settings.allowRooms)} rooms, write ${roomCount(writes)} rooms, push ${roomCount(settings.pushRooms ?? [])} rooms, ${settings.rateLimit.perMinute}/min and ${settings.rateLimit.perHour}/h`;
};

export const roomsCommand = async ({ io, profile, prompter, rooms }: CommandContext): Promise<number> => {
    const before = readRawSettings(profile);
    if (!changed(rooms)) {
        io.out(JSON.stringify({ settings: before, place: sessionPlace() }));
        return 0;
    }
    let after: Settings;
    try {
        after = nextSettings(before, rooms);
    } catch (error) {
        io.err(error instanceof Error ? error.message : String(error));
        return 2;
    }
    if (widens(before, after)) {
        if (!prompter) {
            io.err('Widening what the agent may do needs a person at a terminal. Run dou rooms in a terminal.');
            return 1;
        }
        io.err(`Now: ${summary(before)}`);
        io.err(`New: ${summary(after)}`);
        const answer = (await prompter.ask('Allow the agent this? (y/N) ')).trim().toLowerCase();
        if (answer !== 'y' && answer !== 'yes') {
            io.err('Nothing changed.');
            return 1;
        }
    }
    writeSettingsFile(profile, after);
    io.out(JSON.stringify({ saved: after }));
    return 0;
};
