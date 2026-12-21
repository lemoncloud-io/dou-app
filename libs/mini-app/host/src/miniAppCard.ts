import { originOf } from './origin';
import {
    parseSubWebViewMetaTags,
    subWebViewDescriptionOf,
    subWebViewNameOf,
    SUB_WEBVIEW_MANIFEST_TIMEOUT_MS,
    SUB_WEBVIEW_PERMISSIONS,
    SUB_WEBVIEW_RUNTIME_PERMISSIONS,
    type ManifestFetch,
} from './subWebViewManifest';
import { resolveSameOriginUrl, SUB_WEBVIEW_DOCUMENT_PATH } from './subWebViewMetaTags';

export const MINI_APP_ICON_TYPES = ['image/png', 'image/webp', 'image/jpeg'] as const;

export type MiniAppIconType = (typeof MINI_APP_ICON_TYPES)[number];

export const MINI_APP_ICON_MIN_SIDE = 64;

export const MINI_APP_ICON_MAX_SIDE = 1024;

export const MINI_APP_ICON_BYTE_LIMIT = 256 * 1024;

export type MiniAppIconProblem = 'format' | 'tooHeavy' | 'notSquare' | 'tooSmall' | 'tooLarge';

export interface MiniAppIconFile {
    type: string;
    bytes: number;
    width: number;
    height: number;
}

const mimeOf = (type: string): string => type.split(';')[0].trim().toLowerCase();

export const checkMiniAppIcon = ({ type, bytes, width, height }: MiniAppIconFile): MiniAppIconProblem | null => {
    if (!(MINI_APP_ICON_TYPES as readonly string[]).includes(mimeOf(type))) return 'format';
    if (!Number.isFinite(bytes) || bytes <= 0 || bytes > MINI_APP_ICON_BYTE_LIMIT) return 'tooHeavy';
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || width !== height) return 'notSquare';
    if (width < MINI_APP_ICON_MIN_SIDE) return 'tooSmall';
    if (width > MINI_APP_ICON_MAX_SIDE) return 'tooLarge';
    return null;
};

const ascii = (data: Uint8Array, at: number, text: string): boolean =>
    data.length >= at + text.length && Array.from(text).every((char, i) => data[at + i] === char.charCodeAt(0));

const be16 = (data: Uint8Array, at: number) => (data[at] << 8) | data[at + 1];
const be32 = (data: Uint8Array, at: number) =>
    ((data[at] << 24) >>> 0) + (data[at + 1] << 16) + (data[at + 2] << 8) + data[at + 3];
const le16 = (data: Uint8Array, at: number) => data[at] | (data[at + 1] << 8);
const le24 = (data: Uint8Array, at: number) => data[at] | (data[at + 1] << 8) | (data[at + 2] << 16);

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_FRAMES = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

const jpegSize = (data: Uint8Array): { width: number; height: number } | null => {
    let at = 2;
    while (at + 9 < data.length) {
        if (data[at] !== 0xff) return null;
        const marker = data[at + 1];
        if (marker === 0xff) {
            at += 1;
            continue;
        }
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
            at += 2;
            continue;
        }
        if (JPEG_FRAMES.has(marker)) return { height: be16(data, at + 5), width: be16(data, at + 7) };
        at += 2 + be16(data, at + 2);
    }
    return null;
};

export const readMiniAppIconHeader = (
    data: Uint8Array
): { type: MiniAppIconType; width: number; height: number } | null => {
    if (data.length >= 24 && PNG_SIGNATURE.every((byte, i) => data[i] === byte) && ascii(data, 12, 'IHDR')) {
        return { type: 'image/png', width: be32(data, 16), height: be32(data, 20) };
    }
    if (data.length >= 4 && data[0] === 0xff && data[1] === 0xd8) {
        const size = jpegSize(data);
        return size ? { type: 'image/jpeg', ...size } : null;
    }
    if (ascii(data, 0, 'RIFF') && ascii(data, 8, 'WEBP')) {
        if (
            ascii(data, 12, 'VP8 ') &&
            data.length >= 30 &&
            data[23] === 0x9d &&
            data[24] === 0x01 &&
            data[25] === 0x2a
        ) {
            return { type: 'image/webp', width: le16(data, 26) & 0x3fff, height: le16(data, 28) & 0x3fff };
        }
        if (ascii(data, 12, 'VP8L') && data.length >= 25 && data[20] === 0x2f) {
            const [b0, b1, b2, b3] = [data[21], data[22], data[23], data[24]];
            return {
                type: 'image/webp',
                width: 1 + (((b1 & 0x3f) << 8) | b0),
                height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
            };
        }
        if (ascii(data, 12, 'VP8X') && data.length >= 30) {
            return { type: 'image/webp', width: 1 + le24(data, 24), height: 1 + le24(data, 27) };
        }
    }
    return null;
};

export interface MiniAppMeta {
    name?: string;
    description?: string;
    icon?: string;
    permissions: string[];
}

export interface MiniAppCard extends MiniAppMeta {
    name: string;
}

const DECLARABLE: readonly string[] = [...SUB_WEBVIEW_PERMISSIONS, ...SUB_WEBVIEW_RUNTIME_PERMISSIONS];

export const miniAppDocumentUrl = (url: string): string | null => {
    const origin = originOf(url);
    return origin ? `${origin}${SUB_WEBVIEW_DOCUMENT_PATH}` : null;
};

export const miniAppIconUrlOf = (value: unknown, url: string): string | undefined => {
    const documentUrl = miniAppDocumentUrl(url);
    if (typeof value !== 'string' || !documentUrl || !/^https:\/\//i.test(documentUrl)) return undefined;
    return resolveSameOriginUrl(value, documentUrl) === value ? value : undefined;
};

const permissionsOf = (value: unknown): string[] =>
    Array.isArray(value) ? DECLARABLE.filter(permission => value.includes(permission)) : [];

export const miniAppCardOf = (registered: { name: string; url: string }, meta: unknown): MiniAppCard => {
    const found = meta && typeof meta === 'object' ? (meta as Record<string, unknown>) : {};
    const description = subWebViewDescriptionOf(found.description);
    const icon = miniAppIconUrlOf(found.icon, registered.url);
    return {
        name: subWebViewNameOf(found.name) ?? registered.name,
        ...(description ? { description } : {}),
        ...(icon ? { icon } : {}),
        permissions: permissionsOf(found.permissions),
    };
};

export class MiniAppMetaUnreachable extends Error {
    override name = 'MiniAppMetaUnreachable';
}

const isPassing = (status: number) => status >= 500 || status === 408 || status === 429;

const withinLimit = async <T>(timeoutMs: number | undefined, run: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs ?? SUB_WEBVIEW_MANIFEST_TIMEOUT_MS);
    try {
        return await run(controller.signal);
    } finally {
        clearTimeout(timer);
    }
};

export const fetchMiniAppMeta = (
    url: string,
    deps: { fetch: ManifestFetch; timeoutMs?: number }
): Promise<MiniAppMeta | null> => {
    const origin = originOf(url);
    const documentUrl = miniAppDocumentUrl(url);
    if (!origin || !documentUrl) return Promise.resolve(null);
    return withinLimit(deps.timeoutMs, async signal => {
        let page: Awaited<ReturnType<ManifestFetch>>;
        let html: string;
        try {
            page = await deps.fetch(documentUrl, { signal });
            html = page.ok ? await page.text() : '';
        } catch (e) {
            throw new MiniAppMetaUnreachable((e as Error)?.message ?? 'fetch failed');
        }
        if (isPassing(page.status)) throw new MiniAppMetaUnreachable(`status ${page.status}`);
        if (!page.ok || (page.url && originOf(page.url) !== origin)) return null;
        const tags = parseSubWebViewMetaTags(html, page.url || documentUrl);
        if (!tags) return null;
        return {
            ...(tags.name ? { name: tags.name } : {}),
            ...(tags.description ? { description: tags.description } : {}),
            ...(tags.icon ? { icon: tags.icon } : {}),
            permissions: [...tags.permissions, ...tags.runtimePermissions],
        };
    });
};

export type MiniAppIconFetch = (
    url: string,
    init: { signal: AbortSignal; limit: number; types: readonly string[] }
) => Promise<{ ok: boolean; status: number; url: string; type: string; data: Uint8Array | null }>;

export interface CheckedMiniAppIcon {
    type: MiniAppIconType;
    data: Uint8Array;
}

export const fetchMiniAppIcon = (
    icon: string,
    appUrl: string,
    deps: { fetchIcon: MiniAppIconFetch; timeoutMs?: number }
): Promise<CheckedMiniAppIcon | null> => {
    const origin = originOf(appUrl);
    if (!origin || miniAppIconUrlOf(icon, appUrl) !== icon) return Promise.resolve(null);
    return withinLimit(deps.timeoutMs, async signal => {
        let file: Awaited<ReturnType<MiniAppIconFetch>>;
        try {
            file = await deps.fetchIcon(icon, { signal, limit: MINI_APP_ICON_BYTE_LIMIT, types: MINI_APP_ICON_TYPES });
        } catch (e) {
            throw new MiniAppMetaUnreachable((e as Error)?.message ?? 'fetch failed');
        }
        if (isPassing(file.status)) throw new MiniAppMetaUnreachable(`status ${file.status}`);
        if (!file.ok || (file.url && originOf(file.url) !== origin)) return null;
        const type = mimeOf(file.type);
        if (!file.data) return null;
        const header = readMiniAppIconHeader(file.data);
        if (!header || header.type !== type) return null;
        const problem = checkMiniAppIcon({ type, bytes: file.data.length, width: header.width, height: header.height });
        return problem ? null : { type: header.type, data: file.data };
    });
};
