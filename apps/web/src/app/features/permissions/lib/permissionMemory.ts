import { runtime } from '@chatic/runtime-react';

import { PERMISSION_KINDS, type PermissionKind } from './permissionDecision';

export const REFUSED_KEY = 'ui.permissionsRefused';
export const RESUME_KEY = 'ui.permissionResume';
export const RESUME_WINDOW_MS = 10 * 60_000;

export interface PermissionResume {
    kind: PermissionKind;
    path: string;
    at: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

export const readRefused = (raw: unknown): Partial<Record<PermissionKind, true>> => {
    if (!isRecord(raw)) return {};
    return Object.fromEntries(PERMISSION_KINDS.filter(kind => raw[kind] === true).map(kind => [kind, true]));
};

const refused = () => readRefused(runtime.settings.get(REFUSED_KEY));

export const wasRefused = (kind: PermissionKind): boolean => refused()[kind] === true;

export const rememberRefusal = (kind: PermissionKind): void => {
    if (wasRefused(kind)) return;
    runtime.settings.set(REFUSED_KEY, { ...refused(), [kind]: true }, { lane: 'local' });
};

export const forgetRefusal = (kind: PermissionKind): void => {
    if (!wasRefused(kind)) return;
    const rest = Object.entries(refused()).filter(([refusedKind]) => refusedKind !== kind);
    runtime.settings.set(REFUSED_KEY, Object.fromEntries(rest), { lane: 'local' });
};

export const noteUsable = (kind: PermissionKind): void => {
    if (kind === 'NOTIFICATIONS') rememberRefusal(kind);
    else forgetRefusal(kind);
};

export const rememberResume = (kind: PermissionKind, path: string, at = Date.now()): void => {
    runtime.settings.set(RESUME_KEY, { kind, path, at }, { lane: 'local' });
};

export const clearResume = (): void => {
    if (readResume(runtime.settings.get(RESUME_KEY)) === null) return;
    runtime.settings.set(RESUME_KEY, {}, { lane: 'local' });
};

export const readResume = (raw: unknown): PermissionResume | null => {
    if (!isRecord(raw)) return null;
    const { kind, path, at } = raw;
    if (!PERMISSION_KINDS.includes(kind as PermissionKind)) return null;
    if (typeof path !== 'string' || !path.startsWith('/') || typeof at !== 'number') return null;
    return { kind: kind as PermissionKind, path, at };
};

export const takeResume = (now = Date.now()): PermissionResume | null => {
    const resume = readResume(runtime.settings.get(RESUME_KEY));
    if (!resume) return null;
    clearResume();
    const age = now - resume.at;
    return age >= 0 && age <= RESUME_WINDOW_MS ? resume : null;
};
