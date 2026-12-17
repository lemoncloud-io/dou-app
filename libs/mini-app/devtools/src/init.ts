import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';

import { listFiles } from './files';
import { DISPLAYS, MANIFEST_PERMISSIONS, ORIENTATIONS } from './permissions';
import { MESSAGES, systemLanguage, type Language } from './verify';

export const TEMPLATES = ['vanilla', 'react'] as const;
export type Template = (typeof TEMPLATES)[number];

export const SKILL_PATH = '.claude/skills/chatic-app/SKILL.md';

const SDK_PACKAGE = '@lemoncloud/chatic-apps-sdk';
const DEVTOOLS_PACKAGE = '@lemoncloud/chatic-apps-devtools';

const PINNED: Record<Template, { dependencies: Record<string, string>; devDependencies: Record<string, string> }> = {
    vanilla: {
        dependencies: {},
        devDependencies: { typescript: '5.9.3', vite: '7.3.0' },
    },
    react: {
        dependencies: { react: '19.2.0', 'react-dom': '19.2.0' },
        devDependencies: {
            '@types/react': '19.2.2',
            '@types/react-dom': '19.2.2',
            '@vitejs/plugin-react': '5.1.0',
            typescript: '5.9.3',
            vite: '7.3.0',
        },
    },
};

export interface InitOptions {
    dir: string;
    name?: string;
    template?: Template;
    permissions?: string[];
    display?: string;
    orientation?: string;
    language?: Language;
    sdkDir?: string;
    devtoolsVersion?: string;
    templatesDir?: string;
    ask?: (question: string) => Promise<string>;
}

export interface InitResult {
    dir: string;
    name: string;
    language: Language;
    files: string[];
}

export class InitError extends Error {}

const sorted = (record: Record<string, string>) =>
    Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));

const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;

const here = () => (typeof __dirname === 'string' ? __dirname : dirname(realpathSync(process.argv[1] ?? '.')));

export const findTemplatesDir = (from = here()): string => {
    for (const candidate of [join(from, 'templates'), join(from, '..', 'templates')]) {
        if (existsSync(join(candidate, 'MINIAPP.md'))) return candidate;
    }
    throw new InitError(`The starting files are missing beside ${from}: reinstall ${DEVTOOLS_PACKAGE}.`);
};

export const findSdkDir = (from = here()): string => {
    try {
        return dirname(createRequire(join(from, 'noop.js')).resolve(`${SDK_PACKAGE}/package.json`));
    } catch {
        throw new InitError(
            `${SDK_PACKAGE} was not found beside ${DEVTOOLS_PACKAGE}: install both, then run init again.`
        );
    }
};

export const ownVersion = (from = here()): string => {
    for (const candidate of [join(from, 'package.json'), join(from, '..', 'package.publish.json')]) {
        if (existsSync(candidate)) {
            const manifest = readJson(candidate);
            if (manifest.name === DEVTOOLS_PACKAGE && typeof manifest.version === 'string') return manifest.version;
        }
    }
    throw new InitError(`The version of ${DEVTOOLS_PACKAGE} could not be read.`);
};

const NOT_COUNTED = new Set(['.DS_Store', 'Thumbs.db', '.git', 'MINIAPP.md']);

const isEmptyFolder = (dir: string) =>
    !existsSync(dir) || (statSync(dir).isDirectory() && readdirSync(dir).every(name => NOT_COUNTED.has(name)));

const dropPointerLine = (text: string) => text.replace(/^> (?:Korean|English): [^\n]*\n\n?/m, '');

const fill = (text: string, values: Record<string, string>) =>
    text.replace(/\{\{(\w+)\}\}/g, (match, key: string) => values[key] ?? match);

const escapeHtml = (text: string) =>
    text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] as string);

const packageName = (folder: string) =>
    folder
        .toLowerCase()
        .replace(/[^a-z0-9-_.]+/g, '-')
        .replace(/^[-_.]+|[-_.]+$/g, '') || 'my-mini-app';

export const init = async (options: InitOptions): Promise<InitResult> => {
    const dir = resolve(options.dir);
    const language = options.language ?? systemLanguage();
    const text = MESSAGES[language].init;
    const template = options.template ?? 'vanilla';
    const permissions = options.permissions ?? [];
    const unknown = permissions.filter(permission => !(MANIFEST_PERMISSIONS as readonly string[]).includes(permission));
    if (unknown.length) throw new InitError(text.unknownPermission(unknown.join(', ')));
    const display = options.display ?? 'clean';
    const orientation = options.orientation ?? 'portrait';
    if (!(DISPLAYS as readonly string[]).includes(display)) {
        throw new InitError(`--display takes ${DISPLAYS.join(', ')}.`);
    }
    if (!(ORIENTATIONS as readonly string[]).includes(orientation)) {
        throw new InitError(`--orientation takes ${ORIENTATIONS.join(', ')}.`);
    }
    if (!isEmptyFolder(dir)) throw new InitError(text.notEmpty(dir));

    const folder = basename(dir);
    let name = options.name?.trim();
    if (!name && options.ask) name = (await options.ask(text.askName(folder))).trim();
    if (!name) name = folder;

    const sdkDir = options.sdkDir ?? findSdkDir();
    const templatesDir = options.templatesDir ?? findTemplatesDir();
    const sdkVersion = String(readJson(join(sdkDir, 'package.json')).version);
    const devtoolsVersion = options.devtoolsVersion ?? ownVersion();
    const suffix = language === 'ko' ? '.ko' : '';
    const sdkAgents = join(sdkDir, `AGENTS${suffix}.md`);
    const sdkSkill = join(sdkDir, 'skill', `SKILL${suffix}.md`);
    for (const file of [sdkAgents, sdkSkill]) {
        if (!existsSync(file)) throw new InitError(text.sdkFileMissing(file));
    }

    const values = { name };

    mkdirSync(dir, { recursive: true });
    const write = (path: string, contents: string | Buffer) => {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), contents);
    };

    const own = join(templatesDir, template);
    for (const path of listFiles(own)) {
        const source = join(own, path);
        if (path === 'index.html') {
            const tags = {
                name,
                description: text.description,
                permissions: permissions.join(','),
                display,
                orientation,
            };
            const escaped = Object.fromEntries(Object.entries(tags).map(([key, value]) => [key, escapeHtml(value)]));
            write(path, fill(readFileSync(source, 'utf8'), escaped));
        } else write(path, readFileSync(source));
    }

    const pinned = PINNED[template];
    write(
        'package.json',
        `${JSON.stringify(
            {
                name: packageName(folder),
                private: true,
                type: 'module',
                scripts: {
                    dev: 'vite',
                    build: 'tsc --noEmit && vite build',
                    verify: 'chatic-apps verify',
                    bundle: 'chatic-apps bundle',
                },
                dependencies: sorted({ [SDK_PACKAGE]: sdkVersion, ...pinned.dependencies }),
                devDependencies: sorted({ [DEVTOOLS_PACKAGE]: devtoolsVersion, ...pinned.devDependencies }),
            },
            null,
            4
        )}\n`
    );
    const plan = existsSync(join(dir, 'MINIAPP.md'));
    if (!plan) write('MINIAPP.md', fill(readFileSync(join(templatesDir, 'MINIAPP.md'), 'utf8'), values));
    write(SKILL_PATH, dropPointerLine(readFileSync(sdkSkill, 'utf8')));
    write(
        'AGENTS.md',
        [
            text.agentsPointer(SKILL_PATH),
            '',
            dropPointerLine(readFileSync(sdkAgents, 'utf8')).trimEnd(),
            '',
            text.thisProject({
                name,
                template,
                permissions,
                display,
                orientation,
                sdk: `${SDK_PACKAGE} ${sdkVersion}`,
                devtools: `${DEVTOOLS_PACKAGE} ${devtoolsVersion}`,
            }),
            '',
        ].join('\n')
    );
    write('.gitignore', ['node_modules', 'dist', '.env', '*.local', '*.zip', ''].join('\n'));

    return { dir, name, language, files: listFiles(dir) };
};

export const runInstall = (dir: string, scripts: string[][] = [['install'], ['run', 'build'], ['run', 'verify']]) => {
    for (const args of scripts) {
        const result = spawnSync('npm', args, { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' });
        if (result.status !== 0) return false;
    }
    return true;
};
