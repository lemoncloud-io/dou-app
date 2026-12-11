import type { AgentSettings, AgentSettingsChange, AgentTier } from '@chatic/host-web-desktop-shell';

export const EVERY_ROOM = '*';

export const PER_MINUTE_MAX = 600;
export const PER_HOUR_MAX = 10_000;

export interface PermissionDraft {
    tier: AgentTier;
    readEvery: boolean;
    allowRooms: string[];
    writeEvery: boolean;
    writeRooms: string[];
    perMinute: string;
    perHour: string;
}

export const draftOf = (settings: AgentSettings): PermissionDraft => ({
    tier: settings.tier,
    readEvery: settings.allowRooms.includes(EVERY_ROOM),
    allowRooms: settings.allowRooms.filter(id => id !== EVERY_ROOM),
    writeEvery: settings.writeRooms === undefined || settings.writeRooms.includes(EVERY_ROOM),
    writeRooms: (settings.writeRooms ?? []).filter(id => id !== EVERY_ROOM),
    perMinute: String(settings.rateLimit.perMinute),
    perHour: String(settings.rateLimit.perHour),
});

const wholeIn = (value: string, max: number): boolean =>
    /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= max;

export type LimitProblem = 'range' | 'order' | null;

export const limitProblem = (draft: PermissionDraft): LimitProblem => {
    if (!wholeIn(draft.perMinute, PER_MINUTE_MAX) || !wholeIn(draft.perHour, PER_HOUR_MAX)) return 'range';
    return Number(draft.perHour) < Number(draft.perMinute) ? 'order' : null;
};

export const canRead = (draft: PermissionDraft, roomId: string): boolean =>
    draft.readEvery || draft.allowRooms.includes(roomId);

const writeRoomsOf = (draft: PermissionDraft): string[] => {
    if (!draft.writeEvery) return draft.writeRooms.filter(id => canRead(draft, id));
    return draft.readEvery ? [EVERY_ROOM] : draft.allowRooms;
};

export const changeOf = (draft: PermissionDraft): AgentSettingsChange => ({
    tier: draft.tier,
    allowRooms: draft.readEvery ? [EVERY_ROOM] : draft.allowRooms,
    writeRooms: writeRoomsOf(draft),
    perMinute: Number(draft.perMinute),
    perHour: Number(draft.perHour),
});

export const toggled = (list: string[], id: string, on: boolean): string[] =>
    on ? [...list.filter(item => item !== id), id] : list.filter(item => item !== id);
