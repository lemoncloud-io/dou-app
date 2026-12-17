import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

import { lineOf, listFiles, withoutComments } from './files';
import { MANIFEST, META_NAMES, hasAppTags, readMetaTags, splitPermissions, type MetaTags } from './meta';
import {
    CALL_PATTERNS,
    DATA_METHOD_NAME,
    DATA_METHODS,
    DISPLAYS,
    MANIFEST_FIELDS,
    MANIFEST_PERMISSIONS,
    NAME_LIMIT,
    ORIENTATIONS,
    type ManifestPermission,
} from './permissions';

/**
 * The checker: reads the meta tags of a page's built `index.html` (its manifest only when it has none),
 * its source and its built bundle, and reports what breaks a rule the app or the package guide sets. It
 * only reads — nothing of the page runs here.
 */

export type RuleId =
    | 'meta/missing'
    | 'meta/name'
    | 'meta/description'
    | 'meta/icon'
    | 'meta/permissions'
    | 'meta/unknown-permission'
    | 'meta/display'
    | 'meta/orientation'
    | 'meta/script-only'
    | 'meta/unused-permission'
    | 'meta/missing-permission'
    | 'meta/manifest-only'
    | 'meta/manifest-ignored'
    | 'manifest/invalid'
    | 'manifest/version'
    | 'manifest/name'
    | 'manifest/unknown-field'
    | 'manifest/unknown-permission'
    | 'manifest/display'
    | 'manifest/orientation'
    | 'manifest/unused-permission'
    | 'manifest/missing-permission'
    | 'code/unknown-data-method'
    | 'code/local-storage'
    | 'code/os-theme'
    | 'code/history-routing'
    | 'code/popup'
    | 'code/version-compare'
    | 'code/error-message'
    | 'bundle/missing'
    | 'bundle/layout'
    | 'bundle/build-output-only'
    | 'bundle/mock';

/** Every rule, with what it is for: the README's table, and the list a broken page is tried against. */
export const RULES: Readonly<Record<RuleId, string>> = {
    'meta/missing': 'The built `index.html` has the meta tags the app reads (or, for now, a manifest).',
    'meta/name': '`application-name` (or `<title>`) names the page in 1 to 100 characters.',
    'meta/description': '`description` says in a line what the page does.',
    'meta/icon': '`apple-touch-icon` or `icon` points at a file in the build.',
    'meta/permissions': '`chatic:permissions` is there, empty when the page asks for nothing.',
    'meta/unknown-permission': 'Every name in `chatic:permissions` is one the app knows; it drops the rest.',
    'meta/display': '`chatic:display` is `clean`, `titled` or `immersive`.',
    'meta/orientation': '`chatic:orientation` is `any`, `portrait` or `landscape`.',
    'meta/script-only': 'The tags are written in `index.html`; the app never sees a tag a script adds.',
    'meta/unused-permission': 'Every permission asked for is used: ask only for what the page needs.',
    'meta/missing-permission': 'Every call that needs a permission has it in `chatic:permissions`.',
    'meta/manifest-only': 'Warning: the page declares itself in a manifest only; move it to meta tags.',
    'meta/manifest-ignored': 'Warning: with meta tags the app ignores the manifest; it can go.',
    'manifest/invalid': 'The manifest is a JSON object.',
    'manifest/version': '`manifestVersion` is `1`; the app ignores any other manifest whole.',
    'manifest/name': '`name` is 1 to 100 characters.',
    'manifest/unknown-field': 'Every field is one the app reads; it ignores the rest silently.',
    'manifest/unknown-permission': 'Every permission is one the app knows.',
    'manifest/display': '`display` is `clean`, `titled` or `immersive`.',
    'manifest/orientation': '`orientation` is `any`, `portrait` or `landscape`.',
    'manifest/unused-permission': 'Every permission asked for is used: ask only for what the page needs.',
    'manifest/missing-permission': 'Every call that needs a permission has it in the manifest.',
    'code/unknown-data-method': 'A cloud data method is one the library types; the app refuses the rest.',
    'code/local-storage': "The page's data goes in `apps.storage`, not `localStorage`.",
    'code/os-theme': "The theme comes from `apps.context.theme`, not the phone's `prefers-color-scheme`.",
    'code/history-routing': 'Screens are an in-memory stack, not browser history or the hash.',
    'code/popup': 'No popups and no `window.opener`: a popup replaces the page in the app.',
    'code/version-compare': 'Ask `apps.supports(…)`; never compare version numbers.',
    'code/error-message': "Branch on an error's `code`, never its `message`.",
    'bundle/missing': 'The page is built: the bundle folder exists.',
    'bundle/layout': 'The bundle has the built `index.html` at its top.',
    'bundle/build-output-only': 'The bundle holds build output only: no sources, maps, packages or dotfiles.',
    'bundle/mock': 'The mock of the app is not in the production bundle.',
};

/** An `error` fails the check; a `warning` is said and passes. */
export type Severity = 'error' | 'warning';

/** The rules that warn and pass. */
export const WARNINGS: ReadonlySet<RuleId> = new Set<RuleId>(['meta/manifest-only', 'meta/manifest-ignored']);

export interface Finding {
    rule: RuleId;
    severity: Severity;
    message: string;
    /** Relative to the project, with `/` between parts. */
    file?: string;
    line?: number;
    /** What it is about — the permission, field or method — for a reader's message. */
    subject?: string;
}

/** A place the page's code talks to the network, listed for the author to review; never a failure. */
export interface NetworkTarget {
    /** The origin when the address is written out, else the expression the page passes. */
    target: string;
    /** `fetch`, `WebSocket`, … or `address` for a host named in the bundle. */
    via: string;
    file: string;
    line: number;
}

export interface BundleSize {
    files: number;
    bytes: number;
    /** By extension: `.js`, `.css`, … */
    byType: Record<string, number>;
}

export interface CheckResult {
    /** No finding is an error; warnings pass. */
    ok: boolean;
    findings: Finding[];
    networkTargets: NetworkTarget[];
    bundle: BundleSize | null;
    /** Where the page's details were read: its meta tags, its manifest (it has no tags), or neither. */
    source: 'tags' | 'manifest' | 'none';
    /** The permissions the page asks for, as read. */
    permissions: string[];
}

export interface CheckOptions {
    /** The project's folder. */
    root: string;
    /** The page's sources, relative to `root`; `src` by default, or `root` itself without one. */
    src?: string;
    /** The built bundle, relative to `root` (or absolute); `dist` by default. */
    dist?: string;
}

const SOURCE_EXTENSIONS = new Set([
    '.ts',
    '.tsx',
    '.js',
    '.jsx',
    '.mjs',
    '.cjs',
    '.vue',
    '.svelte',
    '.html',
    '.css',
    '.scss',
]);
const SKIPPED_DIRS = new Set(['node_modules', 'dist', '.git', 'coverage']);
const isTestFile = (file: string) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(file);
const SCRIPT_SOURCE = /\.(?:[cm]?[jt]sx?|vue|svelte)$/;

/** Names of the app's tags written in quotes, as code that makes the tag spells them. */
const TAG_NAME = /['"`](application-name|chatic:[\w-]+)['"`]/g;
/** What code that adds a tag to the page looks like. */
const ADDS_TAG =
    /\bcreateElement\s*\(\s*['"`]meta['"`]|\bsetAttribute\s*\(|\.(?:name|content)\s*=(?!=)|\b(?:head|document)\.(?:append|appendChild|prepend|insertAdjacentHTML)\s*\(|\binnerHTML\s*=|<meta\b/;

const ICON_HREF_REMOTE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/** What the mock writes into a bundle it is part of: its log prefix and its version. */
const MOCK_MARKS = ['[chatic-apps mock]', 'installChaticAppsMock', '0.0.0-mock'];

const CODE_RULES: ReadonlyArray<{ rule: RuleId; pattern: RegExp; message: string }> = [
    {
        rule: 'code/local-storage',
        pattern: /\blocalStorage\b/g,
        message: '`localStorage` goes when the system clears website data; use `apps.storage`.',
    },
    {
        rule: 'code/os-theme',
        pattern: /prefers-color-scheme/g,
        message: "The phone's theme is not the app's; follow `apps.context.theme` and `onContextChange`.",
    },
    {
        rule: 'code/history-routing',
        pattern:
            /\bhistory\.(?:pushState|replaceState)\s*\(|\blocation\.hash\s*=(?!=)|['"](?:hashchange|popstate)['"]|\bcreate(?:Browser|Hash)Router\b|<(?:BrowserRouter|HashRouter)\b/g,
        message: 'With a browser history, Android back at the root walks it instead of closing the page.',
    },
    {
        rule: 'code/popup',
        pattern: /\bwindow\.open(?:er)?\b/g,
        message: 'A popup replaces the page in the app; use `apps.openUrl` for a link and a redirect to log in.',
    },
    {
        rule: 'code/version-compare',
        pattern:
            /\b(?:appVersion|protocolVersion|BRIDGE_VERSION)\b[^;\n<>=]{0,20}?(?:[<>]=?(?![/a-zA-Z>=])\s*[\w'"`(]|\.localeCompare\b)|[\w'"`)]\s*[<>]=?\s*[\w.?]*\b(?:appVersion|protocolVersion|BRIDGE_VERSION)\b|\b(?:semver|compareVersions?)\b[^\n]*\b(?:appVersion|protocolVersion)\b/g,
        message: 'A version number says nothing about what this page may do; ask `apps.supports(…)`.',
    },
    {
        rule: 'code/error-message',
        pattern:
            /\.message\s*(?:===|!==|==|!=)|(?:===|!==|==|!=)\s*[\w.?]*\.message\b|\.message\s*\??\.\s*(?:includes|startsWith|endsWith|match|indexOf|search)\s*\(|\.test\s*\(\s*[\w.?]*\.message\b|switch\s*\(\s*[\w.?]*\.message\s*\)/g,
        message: "An error's message is for people and changes; branch on `error.code`.",
    },
];

const NETWORK_CALLS: ReadonlyArray<{ via: string; pattern: RegExp }> = [
    { via: 'fetch', pattern: /\bfetch\s*\(\s*([^,)\n]*)/g },
    { via: 'WebSocket', pattern: /\bnew\s+WebSocket\s*\(\s*([^,)\n]*)/g },
    { via: 'EventSource', pattern: /\bnew\s+EventSource\s*\(\s*([^,)\n]*)/g },
    { via: 'XMLHttpRequest', pattern: /\.open\s*\(\s*['"`][A-Za-z]+['"`]\s*,\s*([^,)\n]*)/g },
    { via: 'sendBeacon', pattern: /\bsendBeacon\s*\(\s*([^,)\n]*)/g },
    { via: 'axios', pattern: /\baxios(?:\.(?:get|post|put|patch|delete|request))?\s*\(\s*([^,)\n]*)/g },
    { via: 'import', pattern: /\bimport\s*\(\s*(['"`]https?:[^'"`]*['"`])/g },
];

/** An absolute address written out in the bundle: its host is where the built page may talk to. */
const ADDRESS = /\b(?:https?|wss?):\/\/([a-z0-9.-]+\.[a-z]{2,})(?::\d+)?/gi;
/** Hosts a bundle names without talking to them: XML namespaces, the spec links bundlers keep. */
const IGNORED_HOSTS = /^(?:www\.w3\.org|reactjs\.org|react\.dev|github\.com|developer\.mozilla\.org|example\.com)$/;

const originOf = (expression: string): string => {
    const literal = /^['"`]((?:https?|wss?):\/\/[^/'"`$]+)/.exec(expression.trim());
    if (literal) return literal[1];
    const text = expression.trim().replace(/\s+/g, ' ');
    return text.length > 60 ? `${text.slice(0, 57)}…` : text || '(no argument)';
};

const resolveDir = (root: string, dir: string) => (dir.startsWith('/') ? dir : join(root, dir));

/** A finding before its severity is filled in from its rule. */
type Found = Omit<Finding, 'severity'>;

const readManifest = (
    path: string,
    file: string,
    findings: Found[]
): { permissions: string[]; fields: Record<string, unknown> } | null => {
    let value: unknown;
    try {
        value = JSON.parse(readFileSync(path, 'utf8'));
    } catch {
        findings.push({ rule: 'manifest/invalid', file, message: 'The manifest is not valid JSON.' });
        return null;
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        findings.push({ rule: 'manifest/invalid', file, message: 'The manifest must be a JSON object.' });
        return null;
    }
    const manifest = value as Record<string, unknown>;
    if (manifest.manifestVersion !== 1) {
        findings.push({
            rule: 'manifest/version',
            file,
            message: `manifestVersion is ${JSON.stringify(manifest.manifestVersion)}; it must be 1.`,
        });
    }
    const name = typeof manifest.name === 'string' ? manifest.name.trim() : '';
    if (!name || name.length > NAME_LIMIT) {
        findings.push({ rule: 'manifest/name', file, message: `name must be 1 to ${NAME_LIMIT} characters.` });
    }
    for (const field of Object.keys(manifest)) {
        if (!(MANIFEST_FIELDS as readonly string[]).includes(field)) {
            findings.push({
                rule: 'manifest/unknown-field',
                file,
                subject: field,
                message: `The app does not read "${field}".`,
            });
        }
    }
    const declared = manifest.permissions === undefined ? [] : manifest.permissions;
    if (!Array.isArray(declared)) {
        findings.push({ rule: 'manifest/invalid', file, message: 'permissions must be an array.' });
    }
    const permissions = (Array.isArray(declared) ? declared : []).map(String);
    for (const permission of permissions) {
        if (!(MANIFEST_PERMISSIONS as readonly string[]).includes(permission)) {
            findings.push({
                rule: 'manifest/unknown-permission',
                file,
                subject: permission,
                message: `"${permission}" is not a permission the app knows.`,
            });
        }
    }
    if (manifest.display !== undefined && !(DISPLAYS as readonly unknown[]).includes(manifest.display)) {
        findings.push({ rule: 'manifest/display', file, message: `display must be one of ${DISPLAYS.join(', ')}.` });
    }
    if (manifest.orientation !== undefined && !(ORIENTATIONS as readonly unknown[]).includes(manifest.orientation)) {
        findings.push({
            rule: 'manifest/orientation',
            file,
            message: `orientation must be one of ${ORIENTATIONS.join(', ')}.`,
        });
    }
    return { permissions, fields: manifest };
};

const decodedOrAsWritten = (path: string) => {
    try {
        return decodeURIComponent(path);
    } catch {
        return path;
    }
};

/** The rules on the tags themselves, for a page that has the app's tags. */
const checkTags = (tags: MetaTags, distDir: string, file: string, byScript: ReadonlySet<string>, findings: Found[]) => {
    const applicationName = tags.meta[META_NAMES.name]?.trim();
    const name = applicationName || tags.title?.trim() || '';
    if ((!name && !byScript.has(META_NAMES.name)) || name.length > NAME_LIMIT) {
        findings.push({
            rule: 'meta/name',
            file,
            message: name
                ? `The name is ${name.length} characters; the app takes at most ${NAME_LIMIT}.`
                : 'Neither application-name nor <title> names the page.',
        });
    }
    if (!tags.meta[META_NAMES.description]?.trim() && !byScript.has(META_NAMES.description)) {
        findings.push({ rule: 'meta/description', file, message: 'There is no description.' });
    }
    if (tags.icons.length === 0) {
        findings.push({ rule: 'meta/icon', file, message: 'Neither apple-touch-icon nor icon is linked.' });
    }
    for (const href of tags.icons) {
        if (!href.trim() || ICON_HREF_REMOTE.test(href)) continue;
        const path = href.replace(/[?#].*$/, '').replace(/^(?:\.\/)+|^\/+/, '');
        if (!existsSync(join(distDir, decodedOrAsWritten(path)))) {
            findings.push({
                rule: 'meta/icon',
                file,
                subject: href,
                message: `The icon ${href} is not in the build.`,
            });
        }
    }
    const permissions = tags.meta[META_NAMES.permissions];
    if (permissions === undefined && !byScript.has(META_NAMES.permissions)) {
        findings.push({
            rule: 'meta/permissions',
            file,
            message: 'There is no chatic:permissions tag; write it empty when the page asks for nothing.',
        });
    }
    for (const permission of splitPermissions(permissions ?? '')) {
        if (!(MANIFEST_PERMISSIONS as readonly string[]).includes(permission)) {
            findings.push({
                rule: 'meta/unknown-permission',
                file,
                subject: permission,
                message: `"${permission}" is not a permission the app knows.`,
            });
        }
    }
    const display = tags.meta[META_NAMES.display];
    if (display !== undefined && !(DISPLAYS as readonly string[]).includes(display.trim())) {
        findings.push({
            rule: 'meta/display',
            file,
            subject: display,
            message: `chatic:display must be one of ${DISPLAYS.join(', ')}.`,
        });
    }
    const orientation = tags.meta[META_NAMES.orientation];
    if (orientation !== undefined && !(ORIENTATIONS as readonly string[]).includes(orientation.trim())) {
        findings.push({
            rule: 'meta/orientation',
            file,
            subject: orientation,
            message: `chatic:orientation must be one of ${ORIENTATIONS.join(', ')}.`,
        });
    }
};

/** Checks the page in `options.root`. */
export const check = (options: CheckOptions): CheckResult => {
    const { root } = options;
    const findings: Found[] = [];
    const networkTargets: NetworkTarget[] = [];

    const distDir = resolveDir(root, options.dist ?? 'dist');
    const distName = options.dist ?? 'dist';
    let bundle: BundleSize | null = null;
    const built = existsSync(distDir) && statSync(distDir).isDirectory();
    if (!built) {
        findings.push({
            rule: 'bundle/missing',
            message: `No bundle at ${distName}: build the page first, then check again.`,
        });
    } else {
        const files = listFiles(distDir);
        bundle = { files: files.length, bytes: 0, byType: {} };
        for (const file of files) {
            const bytes = statSync(join(distDir, file)).size;
            const type = extname(file) || '(none)';
            bundle.bytes += bytes;
            bundle.byType[type] = (bundle.byType[type] ?? 0) + bytes;
        }
        if (!files.includes('index.html')) {
            findings.push({
                rule: 'bundle/layout',
                message: `${distName}/index.html is missing: it is what / serves, and where the app reads the page's tags.`,
            });
        } else if (/\bsrc=["']\/?src\//.test(readFileSync(join(distDir, 'index.html'), 'utf8'))) {
            findings.push({
                rule: 'bundle/layout',
                file: `${distName}/index.html`,
                message: 'index.html still loads the sources (/src/…): it is the project page, not the built one.',
            });
        }
        for (const file of files) {
            const parts = file.split('/');
            const dotted = parts.find(part => part.startsWith('.') && part !== '.well-known');
            const source =
                parts.some(part => ['node_modules', 'src'].includes(part)) ||
                /(^|\/)(package(-lock)?\.json|yarn\.lock|pnpm-lock\.yaml|tsconfig[^/]*\.json)$/.test(file) ||
                /\.(tsx?|map|vue|svelte)$/.test(file);
            if (dotted || source) {
                findings.push({
                    rule: 'bundle/build-output-only',
                    file: `${distName}/${file}`,
                    message: dotted
                        ? 'A dotfile is not build output; it may hold what should never ship.'
                        : 'Sources, source maps and package files are not build output.',
                });
            }
            if (/\.(m?js|html)$/.test(file)) {
                const text = readFileSync(join(distDir, file), 'utf8');
                if (MOCK_MARKS.some(mark => text.includes(mark))) {
                    findings.push({
                        rule: 'bundle/mock',
                        file: `${distName}/${file}`,
                        message: 'The mock of the app is in the bundle: install it under `import.meta.env.DEV` only.',
                    });
                }
                if (/\.m?js$/.test(file)) {
                    const hosts = new Set<string>();
                    for (const match of text.matchAll(ADDRESS)) {
                        const host = match[1].toLowerCase();
                        if (IGNORED_HOSTS.test(host) || hosts.has(host)) continue;
                        hosts.add(host);
                        networkTargets.push({
                            target: host,
                            via: 'address',
                            file: `${distName}/${file}`,
                            line: lineOf(text, match.index ?? 0),
                        });
                    }
                }
            }
        }
    }

    const builtHtml = built && existsSync(join(distDir, 'index.html')) ? join(distDir, 'index.html') : null;
    const tags: MetaTags | null = builtHtml ? readMetaTags(readFileSync(builtHtml, 'utf8')) : null;
    const htmlFile = `${distName}/index.html`;
    const candidates = [
        ...(built ? [{ path: join(distDir, MANIFEST), file: `${distName}/${MANIFEST}` }] : []),
        { path: join(root, 'public', MANIFEST), file: `public/${MANIFEST}` },
        { path: join(root, MANIFEST), file: MANIFEST },
    ];
    const found = candidates.find(candidate => existsSync(candidate.path));
    /** Read from the tags; or, with none, from the manifest; or, unbuilt, not at all. */
    const source: CheckResult['source'] = !tags ? 'none' : hasAppTags(tags) ? 'tags' : found ? 'manifest' : 'none';
    const manifest = tags && source === 'manifest' && found ? readManifest(found.path, found.file, findings) : null;
    const permissions =
        source === 'tags' && tags
            ? splitPermissions(tags.meta[META_NAMES.permissions] ?? '')
            : (manifest?.permissions ?? []);

    const srcName = options.src ?? (existsSync(join(root, 'src')) ? 'src' : '.');
    const srcDir = resolveDir(root, srcName);
    const sources = [
        ...listFiles(srcDir, name => SKIPPED_DIRS.has(name)).map(file =>
            srcName === '.' ? file : `${srcName.replace(/\/$/, '')}/${file}`
        ),
        ...(srcName !== '.' && existsSync(join(root, 'index.html')) ? ['index.html'] : []),
    ].filter(file => SOURCE_EXTENSIONS.has(extname(file)) && !isTestFile(file));

    const scripted = new Map<string, { file: string; line: number }>();
    const used = new Map<ManifestPermission, { file: string; line: number; call: string }>();
    const use = (permission: ManifestPermission, file: string, line: number, call: string) => {
        if (!used.has(permission)) used.set(permission, { file, line, call });
    };
    for (const file of sources) {
        const text = withoutComments(readFileSync(join(root, file), 'utf8'));
        for (const { rule, pattern, message } of CODE_RULES) {
            for (const match of text.matchAll(pattern)) {
                findings.push({ rule, file, line: lineOf(text, match.index ?? 0), message });
            }
        }
        if (SCRIPT_SOURCE.test(file) && ADDS_TAG.test(text)) {
            for (const match of text.matchAll(TAG_NAME)) {
                if (!scripted.has(match[1])) scripted.set(match[1], { file, line: lineOf(text, match.index ?? 0) });
            }
        }
        const namesSdk = /chatic-apps-sdk/.test(text);
        for (const { pattern, permissions: needs, call } of namesSdk ? CALL_PATTERNS : []) {
            const match = new RegExp(pattern.source, 'g').exec(text);
            if (match) needs.forEach(permission => use(permission, file, lineOf(text, match.index), call));
        }
        for (const match of text.matchAll(DATA_METHOD_NAME)) {
            const method = match[1];
            const line = lineOf(text, match.index ?? 0);
            const permission = (DATA_METHODS as Record<string, ManifestPermission>)[method];
            if (permission) use(permission, file, line, method);
            else {
                findings.push({
                    rule: 'code/unknown-data-method',
                    file,
                    line,
                    subject: method,
                    message: `${method} is not a method the app opens to a page.`,
                });
            }
        }
        for (const { via, pattern } of NETWORK_CALLS) {
            for (const match of text.matchAll(pattern)) {
                networkTargets.push({
                    target: originOf(match[1] ?? ''),
                    via,
                    file,
                    line: lineOf(text, match.index ?? 0),
                });
            }
        }
    }

    if (tags) {
        const statics = new Set([...Object.keys(tags.meta), ...(tags.title ? ['title'] : [])]);
        const scriptOnly = [...scripted].filter(([name]) => !statics.has(name));
        for (const [name, at] of scriptOnly) {
            findings.push({
                rule: 'meta/script-only',
                file: at.file,
                line: at.line,
                subject: name,
                message: `The code adds "${name}" while the page runs; the app reads only the tags in index.html.`,
            });
        }
        const byScript = new Set(scriptOnly.map(([name]) => name));
        if (source === 'tags') checkTags(tags, distDir, htmlFile, byScript, findings);
        else if (source === 'manifest') {
            findings.push({
                rule: 'meta/manifest-only',
                file: found?.file,
                message: 'The page has no meta tags, only a manifest; the app still reads it, for now.',
            });
        } else if (byScript.size === 0) {
            findings.push({
                rule: 'meta/missing',
                file: htmlFile,
                message: 'The built index.html has none of the tags the app reads, and there is no manifest.',
            });
        }
        if (source === 'tags' && found) {
            findings.push({
                rule: 'meta/manifest-ignored',
                file: found.file,
                message: 'The page has meta tags, so the app does not read the manifest.',
            });
        }
    }

    if (source !== 'none') {
        const where = source === 'tags' ? 'chatic:permissions' : 'the manifest';
        for (const permission of permissions) {
            if ((MANIFEST_PERMISSIONS as readonly string[]).includes(permission) && !used.has(permission as never)) {
                findings.push({
                    rule: source === 'tags' ? 'meta/unused-permission' : 'manifest/unused-permission',
                    file: source === 'tags' ? htmlFile : found?.file,
                    subject: permission,
                    message: `"${permission}" is asked for, and nothing in ${srcName} uses it.`,
                });
            }
        }
        for (const [permission, at] of used) {
            if (!permissions.includes(permission)) {
                findings.push({
                    rule: source === 'tags' ? 'meta/missing-permission' : 'manifest/missing-permission',
                    file: at.file,
                    line: at.line,
                    subject: permission,
                    message: `${at.call} needs "${permission}" in ${where}; without it the app refuses it.`,
                });
            }
        }
    }

    const graded = findings.map(finding => ({
        ...finding,
        severity: (WARNINGS.has(finding.rule) ? 'warning' : 'error') as Severity,
    }));
    return {
        ok: graded.every(finding => finding.severity !== 'error'),
        findings: graded,
        networkTargets,
        bundle,
        source,
        permissions,
    };
};

/** The result as the command prints it. */
export const formatCheck = (result: CheckResult): string => {
    const lines: string[] = [];
    for (const finding of result.findings) {
        const at = finding.file ? `${finding.file}${finding.line ? `:${finding.line}` : ''}  ` : '';
        lines.push(`${finding.severity === 'warning' ? '!' : '✗'} ${finding.rule}  ${at}${finding.message}`);
    }
    lines.push('', 'Network targets (review what each one receives; the checker does not block them):');
    if (result.networkTargets.length === 0) lines.push('  none found');
    for (const target of result.networkTargets) {
        lines.push(`  ${target.via.padEnd(14)} ${target.target}  (${target.file}:${target.line})`);
    }
    if (result.bundle) {
        const types = Object.entries(result.bundle.byType)
            .sort(([, a], [, b]) => b - a)
            .map(([type, bytes]) => `${type} ${bytes.toLocaleString('en')}`)
            .join(', ');
        lines.push(
            '',
            `Bundle: ${result.bundle.files} files, ${result.bundle.bytes.toLocaleString('en')} bytes (${types})`
        );
    }
    const errors = result.findings.filter(finding => finding.severity === 'error').length;
    const warnings = result.findings.length - errors;
    lines.push(
        '',
        result.ok
            ? `✓ check passed (${Object.keys(RULES).length} rules${warnings ? `, ${warnings} warning(s)` : ''})`
            : `✗ check failed: ${errors} finding(s)${warnings ? `, ${warnings} warning(s)` : ''}`
    );
    return lines.join('\n');
};
