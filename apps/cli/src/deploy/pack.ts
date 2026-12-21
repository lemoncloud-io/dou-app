import { lstat, readFile, readdir, stat } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';

import { STOP, inputError } from './errors';
import { sha256Hex } from './sigv4';

export const MAX_SITE_FILES = 500;
export const MAX_SITE_BYTES = 128_000_000;
export const REQUEST_FILE_LIMIT_BYTES = 4_000_000;

export interface SiteEntry {
    name: string;
    bytes: Buffer;
}

export interface Artifact {
    zip: Buffer;
    sha256: string;
    files: number;
    bytes: number;
    index: Buffer;
    refs: { path: string; sha256: string }[];
}

const PUBLIC_DOT_NAME = '.well-known';
const KEY_FILE_RE = /\.(pem|key|p12|pfx)$|^id_(rsa|dsa|ecdsa|ed25519)$/;

export const isPrivateName = (name: string): boolean =>
    (name.startsWith('.') && name !== PUBLIC_DOT_NAME) || KEY_FILE_RE.test(name);

export const listSiteFiles = async (root: string, rel = ''): Promise<string[]> => {
    const entries = await readdir(join(root, rel), { withFileTypes: true });
    const nested = await Promise.all(
        entries.map(async (entry): Promise<string[]> => {
            const name = rel ? `${rel}/${entry.name}` : entry.name;
            if (isPrivateName(entry.name)) return [];
            if (entry.isDirectory()) return listSiteFiles(root, name);
            return entry.isFile() ? [name] : [];
        })
    );
    return nested.flat();
};

const u32 = (n: number): Buffer => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(n);
    return b;
};

interface Packed {
    name: Buffer;
    data: Buffer;
    crc: number;
    size: number;
}

const commonHeader = (p: Packed): Buffer => {
    const b = Buffer.alloc(24);
    b.writeUInt16LE(20, 0);
    b.writeUInt16LE(0x0800, 2);
    b.writeUInt16LE(8, 4);
    b.writeUInt16LE(0, 6);
    b.writeUInt16LE(0x21, 8);
    b.writeUInt32LE(p.crc, 10);
    b.writeUInt32LE(p.data.length, 14);
    b.writeUInt32LE(p.size, 18);
    b.writeUInt16LE(p.name.length, 22);
    return b;
};

export const zipOf = (entries: SiteEntry[]): Buffer => {
    const packed: Packed[] = [...entries]
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
        .map(e => ({
            name: Buffer.from(e.name, 'utf8'),
            data: deflateRawSync(e.bytes),
            crc: crc32(e.bytes),
            size: e.bytes.length,
        }));
    const locals = packed.map(p => Buffer.concat([u32(0x04034b50), commonHeader(p), Buffer.alloc(2), p.name, p.data]));
    const offsets = locals.reduce<number[]>((acc, l) => [...acc, (acc[acc.length - 1] ?? 0) + l.length], [0]);
    const central = Buffer.concat(
        packed.map((p, i) => {
            const tail = Buffer.alloc(16);
            tail.writeUInt32LE(offsets[i] ?? 0, 12);
            return Buffer.concat([u32(0x02014b50), Buffer.from([20, 0]), commonHeader(p), tail, p.name]);
        })
    );
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(packed.length, 8);
    end.writeUInt16LE(packed.length, 10);
    end.writeUInt32LE(central.length, 12);
    end.writeUInt32LE(offsets[offsets.length - 1] ?? 0, 16);
    return Buffer.concat([...locals, central, end]);
};

const ATTR_RE = /(?<![\w-])(src|href)(\s*=\s*)(["'])(.*?)\3/gi;

const linkText = (html: string): string => html.replace(/(<(script|style)\b[^>]*>)[\s\S]*?<\/\2\s*>/gi, '$1');

export const rewriteLinks = (html: string, depth = 0, base?: string): string => {
    const up = depth ? '../'.repeat(depth) : './';
    const rel = (value: string): string => (base && value.startsWith(base) ? value.slice(base.length) : value.slice(1));
    return html.replace(ATTR_RE, (match, attr: string, eq: string, q: string, value: string) =>
        value.startsWith('/') && !value.startsWith('//') ? `${attr}${eq}${q}${up}${rel(value)}${q}` : match
    );
};

const ROOT_REF_RE = /(?:["'`]|url\()\/(?!\/)([^"'`()\s?#]+)/g;
const ASSET_RE = /\.(svg|png|jpe?g|gif|webp|avif|ico|bmp|woff2?|ttf|otf|eot|css|m?js|json|mp4|webm|mp3|wav|ogg)$/i;

export const rootRefs = (entries: SiteEntry[]): { ref: string; file: string }[] => {
    const names = new Set(entries.map(e => e.name));
    const found = entries
        .filter(e => /\.(m?js|css)$/.test(e.name))
        .flatMap(e =>
            [...e.bytes.toString('utf8').matchAll(ROOT_REF_RE)]
                .map(m => m[1] ?? '')
                .filter(path => names.has(path) && ASSET_RE.test(path))
                .map(path => ({ ref: `/${path}`, file: e.name }))
        );
    return found.filter((r, i) => found.findIndex(o => o.ref === r.ref) === i);
};

export const checkSiteFolder = async (folder: string | undefined): Promise<string> => {
    if (!folder) {
        throw inputError('bad-input', 'the built site folder is required.\nPass the folder that holds index.html.');
    }
    const found = await stat(folder).catch(() => undefined);
    if (!found?.isDirectory()) {
        throw inputError(
            'bad-input',
            `${folder} is not a folder.\nPass the built site folder (the one that holds index.html), not a file or a zip.`
        );
    }
    const index = await lstat(join(folder, 'index.html')).catch(() => undefined);
    if (!index?.isFile()) {
        throw inputError(
            'no-index',
            `no regular index.html at the top of ${folder}.\n${STOP} ${folder} has no index.html at its top, so nothing was deployed; build the mini app first and pass its output folder.`
        );
    }
    return folder;
};

const tooLarge = (what: string, bytes: number): never => {
    throw inputError(
        'request-too-large',
        `${what} is ${bytes} bytes; the deploy installer takes at most ${REQUEST_FILE_LIMIT_BYTES} bytes in one request.\n${STOP} ${what} is larger than the installer's ${REQUEST_FILE_LIMIT_BYTES}-byte request limit, so nothing was deployed; make the build smaller (fewer or compressed assets).`
    );
};

export const packSite = async (siteDir: string, { base }: { base?: string } = {}): Promise<Artifact> => {
    const names = await listSiteFiles(siteDir);
    if (!names.includes('index.html')) {
        throw inputError(
            'no-index',
            `no regular index.html at the top of ${siteDir}.\n${STOP} ${siteDir} has no index.html at its top, so nothing was deployed.`
        );
    }
    if (names.length > MAX_SITE_FILES) {
        throw inputError(
            'too-many-files',
            `${siteDir} holds ${names.length} files; the limit is ${MAX_SITE_FILES}.\n${STOP} the built site has more than ${MAX_SITE_FILES} files, so nothing was deployed.`
        );
    }
    const sizes = await Promise.all(names.map(n => lstat(join(siteDir, n)).then(s => s.size)));
    const unzipped = sizes.reduce((a, b) => a + b, 0);
    if (unzipped > MAX_SITE_BYTES) {
        throw inputError(
            'artifact-too-large',
            `${siteDir} is ${unzipped} bytes; the limit is ${MAX_SITE_BYTES}.\n${STOP} the built site is larger than ${MAX_SITE_BYTES} bytes, so nothing was deployed.`
        );
    }
    const read = await Promise.all(
        names.map(async (name): Promise<SiteEntry> => ({ name, bytes: await readFile(join(siteDir, name)) }))
    );
    const entries = read.map((e): SiteEntry => {
        if (!e.name.endsWith('.html')) return e;
        const before = e.bytes.toString('utf8');
        const after = rewriteLinks(before, e.name.split('/').length - 1, base);
        return after === before ? e : { name: e.name, bytes: Buffer.from(after, 'utf8') };
    });
    const rooted = rootRefs(entries);
    if (rooted.length) {
        const shown = rooted
            .slice(0, 5)
            .map(r => `"${r.ref}" (${r.file})`)
            .join(', ');
        throw inputError(
            'absolute-paths',
            `the built files point at the site root: ${shown}${rooted.length > 5 ? `, and ${rooted.length - 5} more` : ''}.\n` +
                'The site is served from a folder, so these files would not load. Set the build base path to "./" (for example Vite base) and build again.' +
                (base ? `\nThe site folder is ${base}.` : '')
        );
    }
    const index = entries.find(e => e.name === 'index.html')?.bytes ?? Buffer.alloc(0);
    if (index.length > REQUEST_FILE_LIMIT_BYTES) tooLarge('index.html', index.length);
    const zip = zipOf(entries);
    if (zip.length > REQUEST_FILE_LIMIT_BYTES) tooLarge('the packed site', zip.length);
    const byName = new Map(entries.map(e => [e.name, e.bytes]));
    const refs = [
        ...new Set(
            [...linkText(index.toString('utf8')).matchAll(ATTR_RE)].map(m =>
                posix.normalize((m[4] ?? '').split(/[?#]/)[0] ?? '')
            )
        ),
    ]
        .filter(p => byName.has(p))
        .sort()
        .map(p => ({ path: p, sha256: sha256Hex(byName.get(p) ?? Buffer.alloc(0)) }));
    return {
        zip,
        sha256: sha256Hex(zip),
        files: entries.length,
        bytes: entries.reduce((n, e) => n + e.bytes.length, 0),
        index,
        refs,
    };
};
