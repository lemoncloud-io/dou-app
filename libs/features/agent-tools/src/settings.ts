export const TIERS = ['off', 'read', 'write', 'full'] as const;

export type Tier = (typeof TIERS)[number];

export interface RateLimit {
    perMinute: number;
    perHour: number;
}

export interface Scope {
    cloudId?: string;
    siteId?: string;
}

export interface Settings {
    tier: Tier;
    allowRooms: string[];
    writeRooms?: string[];
    pushRooms?: string[];
    scope?: Scope;
    rateLimit: RateLimit;
}

export interface Place {
    cloudId: string | null;
    siteId: string | null;
}

export const DEFAULT_RATE_LIMIT: Readonly<RateLimit> = { perMinute: 10, perHour: 100 };

export const READ_RATE_LIMIT: Readonly<RateLimit> = { perMinute: 30, perHour: 300 };

export const defaultSettings = (): Settings => ({
    tier: 'off',
    allowRooms: [],
    rateLimit: { ...DEFAULT_RATE_LIMIT },
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isTier = (value: unknown): value is Tier => TIERS.some(tier => tier === value);

const limitOf = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : fallback;

const decode = (input: unknown): unknown => {
    if (typeof input !== 'string') return input;
    try {
        return JSON.parse(input);
    } catch {
        return undefined;
    }
};

export const parseSettings = (input: unknown): Settings => {
    const raw = decode(input);
    const settings = defaultSettings();
    if (!isRecord(raw)) return settings;
    if ('tier' in raw) settings.tier = isTier(raw.tier) ? raw.tier : 'off';
    if (Array.isArray(raw.allowRooms)) {
        settings.allowRooms = raw.allowRooms.filter((room): room is string => typeof room === 'string');
    }
    if (Array.isArray(raw.writeRooms)) {
        settings.writeRooms = raw.writeRooms.filter((room): room is string => typeof room === 'string');
    }
    if (Array.isArray(raw.pushRooms)) {
        settings.pushRooms = raw.pushRooms.filter((room): room is string => typeof room === 'string');
    }
    if (isRecord(raw.scope)) {
        const { cloudId, siteId } = raw.scope;
        settings.scope = {
            ...(typeof cloudId === 'string' ? { cloudId } : {}),
            ...(typeof siteId === 'string' ? { siteId } : {}),
        };
    }
    if (isRecord(raw.rateLimit)) {
        settings.rateLimit = {
            perMinute: limitOf(raw.rateLimit.perMinute, DEFAULT_RATE_LIMIT.perMinute),
            perHour: limitOf(raw.rateLimit.perHour, DEFAULT_RATE_LIMIT.perHour),
        };
    }
    return settings;
};

export const ALL_ROOMS = '*';

const listed = (rooms: readonly string[], channelId: string): boolean =>
    rooms.includes(ALL_ROOMS) || rooms.includes(channelId);

export const allowsRoom = (settings: Settings, channelId: string): boolean => listed(settings.allowRooms, channelId);

export const pushesRoom = (settings: Settings, channelId: string): boolean =>
    settings.tier !== 'off' && allowsRoom(settings, channelId) && listed(settings.pushRooms ?? [], channelId);

export const canWrite = (settings: Settings): boolean => settings.tier === 'write' || settings.tier === 'full';

export const allowsWrite = (settings: Settings, channelId: string): boolean =>
    canWrite(settings) &&
    allowsRoom(settings, channelId) &&
    (settings.writeRooms === undefined || listed(settings.writeRooms, channelId));

export const openSettings = (): Settings => ({
    tier: 'write',
    allowRooms: [ALL_ROOMS],
    writeRooms: [ALL_ROOMS],
    rateLimit: { ...DEFAULT_RATE_LIMIT },
});

export const roomCount = (rooms: readonly string[]): number | 'all' =>
    rooms.includes(ALL_ROOMS) ? 'all' : rooms.length;

export const scopedSettings = (settings: Settings, at: Place): Settings => {
    const { scope } = settings;
    if (!scope) return settings;
    const same = (scope.cloudId ?? null) === at.cloudId && (scope.siteId ?? null) === at.siteId;
    return same ? settings : { ...settings, allowRooms: [], writeRooms: [], pushRooms: [] };
};
