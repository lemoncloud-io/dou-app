import { AgentToolError } from '@chatic/agent-tools';

import type { Stage } from '../stage/presets';

export const NET_FAULTS_ENV = 'DOU_NET_FAULTS';
export const MAX_LATENCY_MS = 30_000;

export type DropReason = 'offline' | 'dropped';

export interface NetState {
    allowed: boolean;
    offline: boolean;
    latencyMs: number;
}

export interface NetSetResult extends NetState {
    dropped: number;
}

export interface Droppable {
    drop(reason: DropReason): void;
}

export interface NetSwitch {
    state(): NetState;
    set(patch: unknown): NetSetResult;
    onChange(listener: () => void): () => void;
    track(socket: Droppable): () => void;
}

export const netFaultsAllowed = (stage: Stage | undefined, env: Record<string, string | undefined>): boolean =>
    stage === 'dev' || env[NET_FAULTS_ENV] === '1';

const KEYS = new Set(['offline', 'latencyMs', 'dropSocket']);

const badParams = (message: string): AgentToolError => new AgentToolError('bad_params', message);

interface NetPatch {
    offline?: boolean;
    latencyMs?: number;
    dropSocket?: boolean;
}

const patchOf = (input: unknown): NetPatch => {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
        throw badParams('pass offline, latencyMs or dropSocket');
    }
    const record = input as Record<string, unknown>;
    const unknown = Object.keys(record).filter(key => !KEYS.has(key));
    if (unknown.length > 0) throw badParams(`unknown field ${unknown[0]}`);
    const { offline, latencyMs, dropSocket } = record;
    if (offline !== undefined && typeof offline !== 'boolean') throw badParams('offline must be true or false');
    if (dropSocket !== undefined && typeof dropSocket !== 'boolean') {
        throw badParams('dropSocket must be true or false');
    }
    if (
        latencyMs !== undefined &&
        (typeof latencyMs !== 'number' || !Number.isInteger(latencyMs) || latencyMs < 0 || latencyMs > MAX_LATENCY_MS)
    ) {
        throw badParams(`latencyMs must be a whole number from 0 to ${MAX_LATENCY_MS}`);
    }
    return {
        ...(offline !== undefined ? { offline } : {}),
        ...(latencyMs !== undefined ? { latencyMs } : {}),
        ...(dropSocket !== undefined ? { dropSocket } : {}),
    };
};

export const createNetSwitch = ({ allowed }: { allowed: boolean }): NetSwitch => {
    let offline = false;
    let latencyMs = 0;
    const listeners = new Set<() => void>();
    const sockets = new Set<Droppable>();

    const state = (): NetState => ({ allowed, offline, latencyMs });

    const dropAll = (reason: DropReason): number => {
        const live = [...sockets];
        sockets.clear();
        live.forEach(socket => socket.drop(reason));
        return live.length;
    };

    return {
        state,
        set(input) {
            const patch = patchOf(input);
            if (!allowed) {
                throw new AgentToolError(
                    'not_allowed',
                    `Network faults work on the dev stage or with ${NET_FAULTS_ENV}=1 only.`
                );
            }
            const wasOffline = offline;
            if (patch.latencyMs !== undefined) latencyMs = patch.latencyMs;
            if (patch.offline !== undefined) offline = patch.offline;
            let dropped = 0;
            if (offline && !wasOffline) dropped = dropAll('offline');
            else if (patch.dropSocket) dropped = dropAll('dropped');
            if (offline !== wasOffline) [...listeners].forEach(listener => listener());
            return { ...state(), dropped };
        },
        onChange(listener) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        track(socket) {
            sockets.add(socket);
            return () => {
                sockets.delete(socket);
            };
        },
    };
};
