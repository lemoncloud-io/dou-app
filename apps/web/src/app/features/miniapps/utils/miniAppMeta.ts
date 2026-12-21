import {
    fetchMiniAppIcon,
    fetchMiniAppMeta,
    type CheckedMiniAppIcon,
    type MiniAppIconFetch,
    type MiniAppMeta,
} from '@chatic/mini-app-host';

import { deviceStore } from '../../../storage';

const PREFIX = 'dou.miniAppMeta.';

const cloudPrefix = (cloudId: string) => `${PREFIX}${encodeURIComponent(cloudId)}/`;

const keyOf = (cloudId: string, id: string) => `${cloudPrefix(cloudId)}${encodeURIComponent(id)}`;

interface StoredMiniAppMeta {
    url: string;
    meta: MiniAppMeta | null;
    readAt: number;
}

export const readStoredMiniAppMeta = (cloudId: string, id: string, url: string): StoredMiniAppMeta | null => {
    const raw = deviceStore.get(keyOf(cloudId, id));
    if (!raw) return null;
    try {
        const stored = JSON.parse(raw) as Partial<StoredMiniAppMeta>;
        if (stored.url !== url || typeof stored.readAt !== 'number') return null;
        return {
            url,
            meta: stored.meta && typeof stored.meta === 'object' ? stored.meta : null,
            readAt: stored.readAt,
        };
    } catch {
        return null;
    }
};

export const storeMiniAppMeta = (cloudId: string, id: string, entry: StoredMiniAppMeta): void => {
    deviceStore.set(keyOf(cloudId, id), JSON.stringify(entry));
};

export const pruneMiniAppMeta = (cloudId: string, keepIds: readonly string[]): void => {
    const keep = new Set(keepIds.map(id => keyOf(cloudId, id)));
    const prefix = cloudPrefix(cloudId);
    for (const key of deviceStore.keys()) {
        if (key.startsWith(prefix) && !keep.has(key)) deviceStore.remove(key);
    }
};

const request = (url: string, signal: AbortSignal) =>
    fetch(url, { signal, mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });

const readUpTo = async (response: Response, limit: number): Promise<Uint8Array | null> => {
    const reader = response.body?.getReader();
    if (!reader) {
        const whole = new Uint8Array(await response.arrayBuffer());
        return whole.length > limit ? null : whole;
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > limit) {
            await reader.cancel();
            return null;
        }
        chunks.push(value);
    }
    const data = new Uint8Array(total);
    let at = 0;
    for (const chunk of chunks) {
        data.set(chunk, at);
        at += chunk.length;
    }
    return data;
};

const fetchIcon: MiniAppIconFetch = async (url, { signal, limit, types }) => {
    const response = await request(url, signal);
    const type = response.headers.get('content-type') ?? '';
    const declared = Number(response.headers.get('content-length') ?? NaN);
    const head = { ok: response.ok, status: response.status, url: response.url, type };
    if (!response.ok || !types.includes(type.split(';')[0].trim().toLowerCase()) || declared > limit) {
        await response.body?.cancel();
        return { ...head, data: null };
    }
    return { ...head, data: await readUpTo(response, limit) };
};

export const readMiniAppMeta = (url: string): Promise<MiniAppMeta | null> =>
    fetchMiniAppMeta(url, { fetch: (target, { signal }) => request(target, signal) });

const base64Of = (data: Uint8Array): string => {
    let text = '';
    for (let at = 0; at < data.length; at += 0x8000) {
        text += String.fromCharCode(...data.subarray(at, at + 0x8000));
    }
    return btoa(text);
};

export const iconSourceOf = ({ type, data }: CheckedMiniAppIcon): string => `data:${type};base64,${base64Of(data)}`;

export const readMiniAppIcon = async (icon: string, appUrl: string): Promise<string | null> => {
    const checked = await fetchMiniAppIcon(icon, appUrl, { fetchIcon });
    return checked ? iconSourceOf(checked) : null;
};
