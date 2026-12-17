import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A page's details as the app reads them: the tags written in its built `index.html`. Only tags that are
 * in the file count — the app reads the file and runs nothing, so a tag a script adds is never seen.
 * The manifest (`.well-known/chatic-app.json`) is read only when the page has none of these tags.
 */

export const MANIFEST = '.well-known/chatic-app.json';

/** The tags the app reads, by `name`. `application-name` or `<title>` names the page. */
export const META_NAMES = {
    name: 'application-name',
    description: 'description',
    permissions: 'chatic:permissions',
    display: 'chatic:display',
    orientation: 'chatic:orientation',
} as const;

export interface MetaTags {
    title?: string;
    /** `<meta name="…" content="…">`, by name, as written (the first of each name). */
    meta: Record<string, string>;
    /** The `href` of each `<link rel="icon">` and `<link rel="apple-touch-icon">`, in order. */
    icons: string[];
}

/** What the page declares, wherever it was read from. */
export interface Declared {
    /** `tags`: its meta tags; `manifest`: it has none, and a manifest; `none`: neither. */
    source: 'tags' | 'manifest' | 'none';
    permissions: string[];
    display?: string;
    orientation?: string;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };

const decode = (text: string) =>
    text.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, entity: string) => ENTITIES[entity] as string);

const attributes = (tag: string): Record<string, string> => {
    const found: Record<string, string> = {};
    for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
        const key = match[1].toLowerCase();
        if (!(key in found)) found[key] = decode(match[2] ?? match[3] ?? match[4] ?? '');
    }
    return found;
};

/** The tags written in `html`; what is inside scripts, styles and comments does not count. */
export const readMetaTags = (html: string): MetaTags => {
    const text = html
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
        .replace(/<style\b[\s\S]*?<\/style\s*>/gi, '');
    const title = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(text)?.[1];
    const meta: Record<string, string> = {};
    for (const match of text.matchAll(/<meta\b[^>]*>/gi)) {
        const { name, content } = attributes(match[0]);
        if (name && !(name.toLowerCase() in meta)) meta[name.toLowerCase()] = content ?? '';
    }
    const icons: string[] = [];
    for (const match of text.matchAll(/<link\b[^>]*>/gi)) {
        const { rel, href } = attributes(match[0]);
        const rels = (rel ?? '').toLowerCase().split(/\s+/);
        if (href !== undefined && (rels.includes('icon') || rels.includes('apple-touch-icon'))) icons.push(href);
    }
    return { ...(title === undefined ? {} : { title: decode(title).trim() }), meta, icons };
};

/** Whether the page has any of the app's own tags; with one, the manifest is not read. */
export const hasAppTags = (tags: MetaTags): boolean =>
    META_NAMES.name in tags.meta || Object.keys(tags.meta).some(name => name.startsWith('chatic:'));

/** The names in a `chatic:permissions` value: comma-separated, spaces around them ignored. */
export const splitPermissions = (content: string): string[] =>
    content
        .split(',')
        .map(name => name.trim())
        .filter(Boolean);

/**
 * What the build in `distDir` declares: its tags if it has any of the app's own, else its manifest. A
 * manifest that cannot be read declares nothing — the checker says what is wrong with it.
 */
export const readDeclared = (distDir: string): Declared => {
    const html = join(distDir, 'index.html');
    const tags = existsSync(html) ? readMetaTags(readFileSync(html, 'utf8')) : null;
    if (tags && hasAppTags(tags)) {
        return {
            source: 'tags',
            permissions: splitPermissions(tags.meta[META_NAMES.permissions] ?? ''),
            display: tags.meta[META_NAMES.display],
            orientation: tags.meta[META_NAMES.orientation],
        };
    }
    const manifest = join(distDir, MANIFEST);
    if (!existsSync(manifest)) return { source: 'none', permissions: [] };
    try {
        const value = JSON.parse(readFileSync(manifest, 'utf8')) as {
            permissions?: unknown;
            display?: unknown;
            orientation?: unknown;
        };
        return {
            source: 'manifest',
            permissions: Array.isArray(value.permissions) ? value.permissions.map(String) : [],
            display: typeof value.display === 'string' ? value.display : undefined,
            orientation: typeof value.orientation === 'string' ? value.orientation : undefined,
        };
    } catch {
        return { source: 'manifest', permissions: [] };
    }
};
