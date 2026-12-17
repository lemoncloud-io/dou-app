import { originOf } from './origin';

export const SUB_WEBVIEW_DOCUMENT_PATH = '/index.html';

export const SUB_WEBVIEW_DOCUMENT_LIMIT = 256 * 1024;

export const SUB_WEBVIEW_DESCRIPTION_LIMIT = 500;

export const SUB_WEBVIEW_ICON_URL_LIMIT = 2048;

export const SUB_WEBVIEW_META_NAMES = {
    name: 'application-name',
    description: 'description',
    permissions: 'chatic:permissions',
    display: 'chatic:display',
    orientation: 'chatic:orientation',
} as const;

export interface SubWebViewMetaTags {
    title?: string;
    meta: Record<string, string>;
    icons: { rel: 'apple-touch-icon' | 'icon'; href: string; size: number }[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const decode = (text: string): string =>
    text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
        if (entity[0] !== '#') return ENTITIES[entity.toLowerCase()] ?? whole;
        const code =
            entity[1] === 'x' || entity[1] === 'X' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
        return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    });

const attributes = (tag: string): Record<string, string> => {
    const found: Record<string, string> = {};
    for (const match of tag.matchAll(/([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)) {
        const key = match[1].toLowerCase();
        if (!(key in found)) found[key] = decode(match[2] ?? match[3] ?? match[4] ?? '');
    }
    return found;
};

const sizeOf = (sizes: string | undefined): number => {
    let largest = 0;
    for (const size of (sizes ?? '').toLowerCase().split(/\s+/)) {
        if (size === 'any') return Number.MAX_SAFE_INTEGER;
        const match = /^(\d+)x(\d+)$/.exec(size);
        if (match) largest = Math.max(largest, Number(match[1]), Number(match[2]));
    }
    return largest;
};

export const readSubWebViewMetaTags = (html: string): SubWebViewMetaTags => {
    const text = html
        .slice(0, SUB_WEBVIEW_DOCUMENT_LIMIT)
        .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
        .replace(/<(script|style|template|noscript|textarea|xmp)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, '');
    const title = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(text)?.[1];
    const meta: Record<string, string> = {};
    for (const match of text.matchAll(/<meta\b[^>]*>/gi)) {
        const { name, content } = attributes(match[0]);
        const key = name?.trim().toLowerCase();
        if (key && !(key in meta)) meta[key] = content ?? '';
    }
    const icons: SubWebViewMetaTags['icons'] = [];
    for (const match of text.matchAll(/<link\b[^>]*>/gi)) {
        const { rel, href, sizes } = attributes(match[0]);
        const rels = (rel ?? '').toLowerCase().split(/\s+/);
        if (href === undefined) continue;
        if (rels.includes('apple-touch-icon')) icons.push({ rel: 'apple-touch-icon', href, size: sizeOf(sizes) });
        else if (rels.includes('icon')) icons.push({ rel: 'icon', href, size: sizeOf(sizes) });
    }
    return { ...(title === undefined ? {} : { title: decode(title) }), meta, icons };
};

export const hasSubWebViewAppTags = (tags: SubWebViewMetaTags): boolean =>
    SUB_WEBVIEW_META_NAMES.name in tags.meta || Object.keys(tags.meta).some(name => name.startsWith('chatic:'));

const isHidden = (code: number) =>
    code < 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x2028 && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069);

export const cleanSubWebViewText = (value: string | undefined): string =>
    Array.from(value ?? '', char => (isHidden(char.codePointAt(0) ?? 0) ? ' ' : char))
        .join('')
        .replace(/\s+/g, ' ')
        .trim();

const SCHEME = /^[a-z][a-z\d+\-.]*:/i;

export const resolveSameOriginUrl = (href: string, base: string): string | null => {
    const origin = originOf(base);
    const ref = href.trim();
    if (!origin || !ref || /[\s\\]/.test(ref) || ref.length > SUB_WEBVIEW_ICON_URL_LIMIT) return null;
    if (SCHEME.test(ref) || ref.startsWith('//')) {
        const absolute = ref.startsWith('//') ? `${origin.split(':')[0]}:${ref}` : ref;
        return originOf(absolute) === origin && /^https?:\/\/[^/?#]+(?:[/?#]|$)/i.test(absolute)
            ? `${origin}${absolute.replace(/^https?:\/\/[^/?#]+/i, '') || '/'}`
            : null;
    }
    const basePath = base.replace(/^https?:\/\/[^/?#]+/i, '').replace(/[?#].*$/, '') || '/';
    const [, path = '', rest = ''] = /^([^?#]*)(.*)$/.exec(ref) ?? [];
    let joined: string;
    if (path.startsWith('/')) joined = path;
    else if (path === '') joined = basePath;
    else joined = `${basePath.slice(0, basePath.lastIndexOf('/') + 1)}${path}`;
    const parts: string[] = [];
    const segments = joined.split('/').slice(1);
    segments.forEach((segment, index) => {
        const last = index === segments.length - 1;
        if (segment === '..') {
            parts.pop();
            if (last) parts.push('');
        } else if (segment === '.') {
            if (last) parts.push('');
        } else parts.push(segment);
    });
    return `${origin}/${parts.join('/')}${rest}`;
};

export const pickSubWebViewIcon = (tags: SubWebViewMetaTags, documentUrl: string): string | undefined => {
    const touch = tags.icons.filter(icon => icon.rel === 'apple-touch-icon');
    const candidates = (touch.length ? touch : tags.icons.filter(icon => icon.rel === 'icon'))
        .map((icon, index) => ({ ...icon, index }))
        .sort((a, b) => b.size - a.size || a.index - b.index);
    for (const icon of candidates) {
        const url = resolveSameOriginUrl(icon.href, documentUrl);
        if (url) return url;
    }
    return undefined;
};

export const splitSubWebViewPermissions = (content: string | undefined): string[] =>
    (content ?? '')
        .split(',')
        .map(name => name.trim())
        .filter(Boolean);
