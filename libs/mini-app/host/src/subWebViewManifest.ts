import type {
    SubWebViewDisplay,
    SubWebViewOrientation,
    SubWebViewPermission,
    SubWebViewRuntimePermission,
} from '@chatic/bridge-messages';
import { SUB_WEBVIEW_TITLE_LIMIT, subWebViewDisplayOf } from '@chatic/mini-app-protocol';

import { originOf } from './origin';
import {
    cleanSubWebViewText,
    hasSubWebViewAppTags,
    pickSubWebViewIcon,
    readSubWebViewMetaTags,
    splitSubWebViewPermissions,
    SUB_WEBVIEW_DESCRIPTION_LIMIT,
    SUB_WEBVIEW_DOCUMENT_PATH,
    SUB_WEBVIEW_META_NAMES,
} from './subWebViewMetaTags';

export const SUB_WEBVIEW_MANIFEST_PATH = '/.well-known/chatic-app.json';

export const SUB_WEBVIEW_MANIFEST_TIMEOUT_MS = 3000;

export const SUB_WEBVIEW_MANIFEST_LIMIT = 16 * 1024;

export interface SubWebViewManifestLogger {
    warn(tag: string, message: string, data?: unknown): void;
}

export interface ResolvedSubWebViewManifest {
    name?: string;
    description?: string;
    icon?: string;
    source?: 'tags' | 'manifest';
    permissions: ReadonlySet<SubWebViewPermission>;
    runtimePermissions: ReadonlySet<SubWebViewRuntimePermission>;
    display: SubWebViewDisplay;
    orientation: SubWebViewOrientation;
}

export const DEFAULT_SUB_WEBVIEW_MANIFEST: ResolvedSubWebViewManifest = Object.freeze({
    permissions: new Set<SubWebViewPermission>(),
    runtimePermissions: new Set<SubWebViewRuntimePermission>(),
    display: 'clean',
    orientation: 'any',
});

export const SUB_WEBVIEW_PERMISSIONS: readonly SubWebViewPermission[] = ['clipboard', 'share', 'openUrl', 'userKey'];
export const SUB_WEBVIEW_RUNTIME_PERMISSIONS: readonly SubWebViewRuntimePermission[] = [
    'session',
    'cloud',
    'place',
    'channel',
    'chat',
    'user',
    'chatSend',
    'chatReact',
];
const ORIENTATIONS: readonly SubWebViewOrientation[] = ['any', 'portrait', 'landscape'];
const NAME_LIMIT = SUB_WEBVIEW_TITLE_LIMIT;

const oneOf = <T extends string>(values: readonly T[], value: unknown, fallback: T): T =>
    values.includes(value as T) ? (value as T) : fallback;

const permissionsOf = (declared: readonly unknown[]) => ({
    permissions: new Set(
        declared.filter((p): p is SubWebViewPermission => SUB_WEBVIEW_PERMISSIONS.includes(p as never))
    ),
    runtimePermissions: new Set(
        declared.filter((p): p is SubWebViewRuntimePermission => SUB_WEBVIEW_RUNTIME_PERMISSIONS.includes(p as never))
    ),
});

export const subWebViewNameOf = (value: unknown): string | undefined => {
    const name = typeof value === 'string' ? cleanSubWebViewText(value) : '';
    return name && name.length <= NAME_LIMIT ? name : undefined;
};

export const subWebViewDescriptionOf = (value: unknown): string | undefined => {
    const description = typeof value === 'string' ? cleanSubWebViewText(value) : '';
    return description && description.length <= SUB_WEBVIEW_DESCRIPTION_LIMIT ? description : undefined;
};

export const parseSubWebViewMetaTags = (html: string, documentUrl: string): ResolvedSubWebViewManifest | null => {
    const tags = readSubWebViewMetaTags(html);
    if (!hasSubWebViewAppTags(tags)) return null;
    const name = subWebViewNameOf(cleanSubWebViewText(tags.meta[SUB_WEBVIEW_META_NAMES.name]) || tags.title);
    const description = subWebViewDescriptionOf(tags.meta[SUB_WEBVIEW_META_NAMES.description]);
    const icon = pickSubWebViewIcon(tags, documentUrl);
    return {
        ...(name ? { name } : {}),
        ...(description ? { description } : {}),
        ...(icon ? { icon } : {}),
        ...permissionsOf(splitSubWebViewPermissions(tags.meta[SUB_WEBVIEW_META_NAMES.permissions])),
        display: subWebViewDisplayOf(tags.meta[SUB_WEBVIEW_META_NAMES.display]?.trim()) ?? 'clean',
        orientation: oneOf(ORIENTATIONS, tags.meta[SUB_WEBVIEW_META_NAMES.orientation]?.trim(), 'any'),
        source: 'tags',
    };
};

export const parseSubWebViewManifest = (text: string): ResolvedSubWebViewManifest | null => {
    let value: unknown;
    try {
        value = JSON.parse(text);
    } catch {
        return null;
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    const manifest = value as Record<string, unknown>;
    if (manifest.manifestVersion !== 1) return null;

    const name = typeof manifest.name === 'string' ? manifest.name.trim() : '';
    const declared: unknown[] = Array.isArray(manifest.permissions) ? manifest.permissions : [];
    return {
        ...(name && name.length <= NAME_LIMIT ? { name } : {}),
        ...permissionsOf(declared),
        display: subWebViewDisplayOf(manifest.display) ?? 'clean',
        orientation: oneOf(ORIENTATIONS, manifest.orientation, 'any'),
    };
};

export type ManifestFetch = (
    url: string,
    init: { signal: AbortSignal }
) => Promise<{
    ok: boolean;
    status: number;
    url: string;
    text(): Promise<string>;
}>;

export interface SubWebViewManifestOutcome {
    manifest: ResolvedSubWebViewManifest;
    transient: boolean;
}

export const fetchSubWebViewManifest = async (
    origin: string,
    deps: { fetch: ManifestFetch; logger: SubWebViewManifestLogger; timeoutMs?: number }
): Promise<SubWebViewManifestOutcome> => {
    const fallback = (reason: string, transient: boolean, extra: Record<string, unknown> = {}) => {
        deps.logger.warn('WEBVIEW', `[sub] manifest not used: ${reason}`, { origin, ...extra });
        return { manifest: DEFAULT_SUB_WEBVIEW_MANIFEST, transient };
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    try {
        const controller = new AbortController();
        timer = setTimeout(() => {
            timedOut = true;
            controller.abort();
        }, deps.timeoutMs ?? SUB_WEBVIEW_MANIFEST_TIMEOUT_MS);

        const documentUrl = `${origin}${SUB_WEBVIEW_DOCUMENT_PATH}`;
        const page = await deps.fetch(documentUrl, { signal: controller.signal });
        if (page.ok && (!page.url || originOf(page.url) === origin)) {
            const fromTags = parseSubWebViewMetaTags(await page.text(), page.url || documentUrl);
            if (fromTags) return { manifest: fromTags, transient: false };
        }

        const response = await deps.fetch(`${origin}${SUB_WEBVIEW_MANIFEST_PATH}`, { signal: controller.signal });
        if (!response.ok) return fallback('no meta tags, and no manifest served', false, { status: response.status });
        if (response.url && originOf(response.url) !== origin) {
            return fallback('redirected off the origin', false, { url: response.url });
        }
        const text = await response.text();
        if (text.length > SUB_WEBVIEW_MANIFEST_LIMIT) return fallback('too large', false, { length: text.length });
        const manifest = parseSubWebViewManifest(text);
        return manifest
            ? { manifest: { ...manifest, source: 'manifest' }, transient: false }
            : fallback('not a version-1 manifest', false);
    } catch (e) {
        return fallback(timedOut ? 'timed out' : 'fetch failed', true, { error: (e as Error)?.message });
    } finally {
        clearTimeout(timer);
    }
};

export interface SubWebViewManifestStore {
    get(origin: string): Promise<ResolvedSubWebViewManifest>;
}

export const createSubWebViewManifestStore = (deps: {
    fetch: ManifestFetch;
    logger: SubWebViewManifestLogger;
    timeoutMs?: number;
}): SubWebViewManifestStore => {
    const cached = new Map<string, ResolvedSubWebViewManifest>();
    const inFlight = new Map<string, Promise<ResolvedSubWebViewManifest>>();

    const load = (origin: string) => {
        const pending = inFlight.get(origin);
        if (pending) return pending;
        const next = fetchSubWebViewManifest(origin, deps)
            .then(({ manifest, transient }) => {
                if (!transient) {
                    cached.set(origin, manifest);
                    return manifest;
                }
                return cached.get(origin) ?? manifest;
            })
            .catch(() => cached.get(origin) ?? DEFAULT_SUB_WEBVIEW_MANIFEST)
            .finally(() => inFlight.delete(origin));
        inFlight.set(origin, next);
        return next;
    };

    return {
        get(origin) {
            const known = cached.get(origin);
            if (!known) return load(origin);
            void load(origin);
            return Promise.resolve(known);
        },
    };
};
