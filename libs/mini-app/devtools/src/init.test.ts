import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { build } from 'esbuild';

import { InitError, SKILL_PATH, init, type InitOptions, type Template } from './init';
import { readMetaTags } from './meta';
import { verify } from './verify';

const REPO = resolve(__dirname, '../../../..');
const SDK = resolve(__dirname, '../../sdk');
const DEVTOOLS = resolve(__dirname, '..');
const MOCK = join(SDK, 'src/mock.ts');

const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

const publishedSdk = (into: string) => {
    mkdirSync(join(into, 'skill'), { recursive: true });
    writeFileSync(join(into, 'package.json'), JSON.stringify(readJson(join(SDK, 'package.publish.json'))));
    for (const [from, to] of [
        ['docs/guide/agent-rules.md', 'AGENTS.md'],
        ['docs/guide/agent-rules.ko.md', 'AGENTS.ko.md'],
        ['skill/SKILL.md', 'skill/SKILL.md'],
        ['skill/SKILL.ko.md', 'skill/SKILL.ko.md'],
    ]) {
        cpSync(join(SDK, from), join(into, to));
    }
    return into;
};

let scratch: string;
let sdkDir: string;

beforeAll(() => {
    scratch = mkdtempSync(join(tmpdir(), 'chatic-apps-init-'));
    sdkDir = publishedSdk(join(scratch, 'sdk'));
});

afterAll(() => rmSync(scratch, { recursive: true, force: true }));

let count = 0;
const create = (options: Partial<InitOptions> = {}) =>
    init({ dir: join(scratch, `quiz-${++count}`), language: 'en', sdkDir, ...options });

const buildPage = async (root: string) => {
    const dist = join(root, 'dist');
    cpSync(join(root, 'public'), dist, { recursive: true });
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    const entry = /src="\/(src\/main\.tsx?)"/.exec(html)?.[1] as string;
    await build({
        entryPoints: [join(root, entry)],
        outfile: join(dist, 'assets/index.js'),
        bundle: true,
        format: 'esm',
        jsx: 'automatic',
        minifySyntax: true,
        logLevel: 'silent',
        nodePaths: [join(REPO, 'node_modules')],
        define: { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true' },
        plugins: [
            {
                name: 'sdk',
                setup: on =>
                    on.onResolve({ filter: /^@lemoncloud\/chatic-apps-sdk/ }, args => ({
                        path: join(SDK, 'src', args.path.endsWith('/mock') ? 'mock.ts' : 'index.ts'),
                    })),
            },
        ],
    });
    writeFileSync(join(dist, 'index.html'), html.replace(`/${entry}`, '/assets/index.js'));
};

describe('init', () => {
    it('lays down a project that runs, and nothing more', async () => {
        const created = await create();
        expect(created.files).toEqual([
            '.claude/skills/chatic-app/SKILL.md',
            '.gitignore',
            'AGENTS.md',
            'MINIAPP.md',
            'index.html',
            'package.json',
            'public/icon.png',
            'src/main.ts',
            'src/mockData.ts',
            'tsconfig.json',
            'vite.config.ts',
        ]);
        const vite = readFileSync(join(created.dir, 'vite.config.ts'), 'utf8');
        expect(vite).toContain("allowedHosts: ['.trycloudflare.com']");
        expect(vite).toContain("base: './'");
        const icon = readFileSync(join(created.dir, 'public/icon.png'));
        expect(icon.subarray(1, 4).toString()).toBe('PNG');
        expect([icon.readUInt32BE(16), icon.readUInt32BE(20)]).toEqual([180, 180]);
        expect(readFileSync(join(created.dir, '.gitignore'), 'utf8').split('\n')).toEqual(
            expect.arrayContaining(['node_modules', 'dist', '.env', '*.zip'])
        );
    });

    it('writes the meta tags into index.html: no permissions, clean and portrait, and no manifest', async () => {
        const created = await create({ name: 'Quiz & "night"' });
        const tags = readMetaTags(readFileSync(join(created.dir, 'index.html'), 'utf8'));
        expect(tags).toEqual({
            title: 'Quiz & "night"',
            meta: {
                viewport: 'width=device-width, initial-scale=1.0',
                'application-name': 'Quiz & "night"',
                description: 'One line on what this mini-app does.',
                'chatic:permissions': '',
                'chatic:display': 'clean',
                'chatic:orientation': 'portrait',
            },
            icons: ['./icon.png', './icon.png'],
        });
        expect(existsSync(join(created.dir, 'public/.well-known/chatic-app.json'))).toBe(false);
        expect(readFileSync(join(created.dir, 'MINIAPP.md'), 'utf8')).toMatch(
            /^# Quiz & "night"\n\nStage: 1 idea — next · /
        );
    });

    it('pins the packages at the versions this repository publishes', async () => {
        const created = await create();
        const manifest = readJson(join(created.dir, 'package.json'));
        expect(manifest.dependencies['@lemoncloud/chatic-apps-sdk']).toBe(
            readJson(join(SDK, 'package.publish.json')).version
        );
        expect(manifest.devDependencies['@lemoncloud/chatic-apps-devtools']).toBe(
            readJson(join(DEVTOOLS, 'package.publish.json')).version
        );
        expect(Object.keys(manifest.scripts)).toEqual(['dev', 'build', 'verify', 'bundle']);
    });

    it('copies the skill, and AGENTS.md points at it on its first line and ends with this project', async () => {
        const created = await create({ name: 'Quiz night' });
        const skill = readFileSync(join(created.dir, SKILL_PATH), 'utf8');
        expect(skill).toMatch(/^---\nname: chatic-mini-app\n/);
        expect(skill).not.toContain('> Korean:');
        expect(skill).toContain('## Stage 1 — the idea');

        const agents = readFileSync(join(created.dir, 'AGENTS.md'), 'utf8');
        expect(agents.split('\n')[0]).toContain(`(./${SKILL_PATH})`);
        expect(agents).toContain('# Rules for an AI assistant writing a Chatic app');
        expect(agents.trimEnd().split('## This project')[1]).toContain('- Name: Quiz night');
    });

    it('asks for the name and nothing else, and an empty answer takes the folder name', async () => {
        const questions: string[] = [];
        const created = await create({
            ask: async question => {
                questions.push(question);
                return '';
            },
        });
        expect(questions).toHaveLength(1);
        expect(created.name).toBe(`quiz-${count}`);
    });

    it('writes nothing into a folder that already has files', async () => {
        const dir = join(scratch, 'taken');
        mkdirSync(dir);
        writeFileSync(join(dir, 'notes.txt'), 'mine');
        await expect(init({ dir, language: 'en', sdkDir, name: 'Taken' })).rejects.toBeInstanceOf(InitError);
        expect(readdirSync(dir)).toEqual(['notes.txt']);
    });

    it('keeps the plan the skill already wrote, and ignores system files', async () => {
        const dir = join(scratch, 'planned');
        mkdirSync(dir);
        writeFileSync(join(dir, 'MINIAPP.md'), '# Planned\n');
        writeFileSync(join(dir, '.DS_Store'), '');
        await init({ dir, language: 'en', sdkDir, name: 'Planned' });
        expect(readFileSync(join(dir, 'MINIAPP.md'), 'utf8')).toBe('# Planned\n');
        expect(readdirSync(dir)).toContain('package.json');
    });

    it('speaks Korean with the Korean rules and skill', async () => {
        const created = await create({ language: 'ko' });
        expect(readFileSync(join(created.dir, 'AGENTS.md'), 'utf8')).toContain('## 이 프로젝트');
        expect(readFileSync(join(created.dir, SKILL_PATH), 'utf8')).toContain('## 1단계');
        expect(readFileSync(join(created.dir, 'index.html'), 'utf8')).toContain(
            '<meta name="description" content="이 미니앱이 하는 일을 한 줄로 적어 주세요." />'
        );
    });

    it('takes the options for those who know them', async () => {
        const created = await create({ template: 'react', permissions: ['share'], display: 'titled' });
        expect(created.files).toEqual(expect.arrayContaining(['src/main.tsx', 'src/App.tsx']));
        expect(readMetaTags(readFileSync(join(created.dir, 'index.html'), 'utf8')).meta).toMatchObject({
            'chatic:permissions': 'share',
            'chatic:display': 'titled',
        });
        await expect(create({ permissions: ['camera'] })).rejects.toBeInstanceOf(InitError);
    });

    it.each(['vanilla', 'react'] as Template[])(
        'makes a %s page that verify passes once built',
        async template => {
            const created = await create({ template });
            await buildPage(created.dir);
            const result = await verify({ root: created.dir, language: 'en', mockModule: MOCK });
            expect(result.items).toEqual([]);
            expect(result.ok).toBe(true);
        },
        60_000
    );

    it('makes a page whose tags verify checks: taken out, it fails; put back, it passes', async () => {
        const created = await create({ name: 'Quiz' });
        await buildPage(created.dir);
        const built = join(created.dir, 'dist/index.html');
        const html = readFileSync(built, 'utf8');
        writeFileSync(
            built,
            html.replace(
                /^\s*<(?:meta name="(?:application-name|description|chatic:[\w-]+)"|link rel="(?:icon|apple-touch-icon)")[^>]*>\n/gm,
                ''
            )
        );
        const stripped = await verify({ root: created.dir, language: 'en', mockModule: MOCK });
        expect(stripped.ok).toBe(false);
        expect(stripped.items.map(item => item.source)).toEqual(['meta/missing']);
        writeFileSync(built, html);
        const fixed = await verify({ root: created.dir, language: 'en', mockModule: MOCK });
        expect(fixed.items).toEqual([]);
        expect(fixed.ok).toBe(true);
    }, 60_000);
});
