import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { check, formatCheck, type CheckResult } from './check';
import { readDeclared, readMetaTags } from './meta';

const TAGS = [
    '<title>Quiz</title>',
    '<meta name="application-name" content="Quiz" />',
    '<meta name="description" content="A quiz for the room." />',
    '<link rel="icon" href="./icon.png" />',
    '<link rel="apple-touch-icon" href="./icon.png" />',
    '<meta name="chatic:permissions" content="share" />',
    '<meta name="chatic:display" content="clean" />',
    '<meta name="chatic:orientation" content="portrait" />',
];

const page = (head: string[]) =>
    `<!doctype html><html><head>\n${head.join('\n')}\n<script type="module" src="./assets/index.js"></script></head><body></body></html>`;

const SHARES = "import { apps } from '@lemoncloud/chatic-apps-sdk';\nawait apps.share({ text: 'hi' });\n";
const MANIFEST = JSON.stringify({ manifestVersion: 1, name: 'Quiz', permissions: ['share'] });

const roots: string[] = [];
const project = (files: Record<string, string>) => {
    const root = mkdtempSync(join(tmpdir(), 'chatic-apps-check-'));
    roots.push(root);
    for (const [path, text] of Object.entries(files)) {
        mkdirSync(join(root, path, '..'), { recursive: true });
        writeFileSync(join(root, path), text);
    }
    return root;
};
afterAll(() => roots.forEach(root => rmSync(root, { recursive: true, force: true })));

const built = (head: string[], extra: Record<string, string> = {}) =>
    project({
        'dist/index.html': page(head),
        'dist/icon.png': 'png',
        'dist/assets/index.js': 'console.log(1)',
        'src/main.ts': SHARES,
        ...extra,
    });

const rules = (result: CheckResult) => result.findings.map(finding => finding.rule);

describe('check reads the meta tags of the built index.html', () => {
    it('passes a page with every tag, and reads its permissions from them', () => {
        const result = check({ root: built(TAGS) });
        expect(result.findings).toEqual([]);
        expect(result.ok).toBe(true);
        expect(result.source).toBe('tags');
        expect(result.permissions).toEqual(['share']);
    });

    it('says what is missing when the tags are taken out, and passes once they are back', () => {
        const root = built([TAGS[0]]);
        const result = check({ root });
        expect(rules(result)).toEqual(['meta/missing']);
        expect(result.ok).toBe(false);
        writeFileSync(join(root, 'dist/index.html'), page(TAGS));
        expect(check({ root }).ok).toBe(true);
    });

    it('names each tag that is missing or wrong', () => {
        const result = check({
            root: built([
                '<meta name="chatic:display" content="fullscreen" />',
                '<meta name="chatic:orientation" content="sideways" />',
                '<meta name="chatic:permissions" content="share,camera" />',
                '<link rel="icon" href="./missing.png" />',
            ]),
        });
        expect(rules(result).sort()).toEqual(
            [
                'meta/name',
                'meta/description',
                'meta/icon',
                'meta/unknown-permission',
                'meta/display',
                'meta/orientation',
            ].sort()
        );
        expect(result.findings.find(finding => finding.rule === 'meta/icon')?.subject).toBe('./missing.png');
        expect(result.findings.find(finding => finding.rule === 'meta/unknown-permission')?.subject).toBe('camera');
    });

    it('takes <title> for the name, and asks for chatic:permissions even when empty', () => {
        const result = check({ root: built(TAGS.filter(tag => !/application-name|chatic:permissions/.test(tag))) });
        expect(rules(result)).toEqual(['meta/permissions', 'meta/missing-permission']);
    });

    it('compares chatic:permissions with what the code calls', () => {
        const unused = check({
            root: built(TAGS.map(tag => tag.replace('content="share"', 'content="share,clipboard"'))),
        });
        expect(unused.findings.map(finding => [finding.rule, finding.subject])).toEqual([
            ['meta/unused-permission', 'clipboard'],
        ]);
        const missing = check({ root: built(TAGS.map(tag => tag.replace('content="share"', 'content=""'))) });
        expect(missing.findings.map(finding => [finding.rule, finding.subject, finding.file])).toEqual([
            ['meta/missing-permission', 'share', 'src/main.ts'],
        ]);
    });

    it('does not count a tag the code adds while the page runs', () => {
        const adds =
            "const tag = document.createElement('meta');\ntag.setAttribute('name', 'chatic:permissions');\ndocument.head.append(tag);\n";
        const result = check({ root: built([TAGS[0]], { 'src/meta.ts': adds }) });
        expect(result.findings.map(finding => [finding.rule, finding.subject, finding.file, finding.line])).toEqual([
            ['meta/script-only', 'chatic:permissions', 'src/meta.ts', 2],
        ]);
        expect(result.ok).toBe(false);
    });

    it('does not read tags inside a script or a comment', () => {
        const tags = readMetaTags(
            '<!-- <meta name="chatic:display" content="titled"> --><script>"<meta name=\'chatic:orientation\' content=\'any\'>"</script>'
        );
        expect(tags.meta).toEqual({});
    });
});

describe('a manifest, for pages made before the tags', () => {
    it('is read when there are no tags: a warning, and the check passes', () => {
        const root = built([TAGS[0]], { 'dist/.well-known/chatic-app.json': MANIFEST });
        const result = check({ root });
        expect(result.findings.map(finding => [finding.rule, finding.severity])).toEqual([
            ['meta/manifest-only', 'warning'],
        ]);
        expect(result.ok).toBe(true);
        expect(result.source).toBe('manifest');
        expect(result.permissions).toEqual(['share']);
        expect(readDeclared(join(root, 'dist'))).toEqual({
            source: 'manifest',
            permissions: ['share'],
            display: undefined,
            orientation: undefined,
        });
        expect(formatCheck(result)).toContain('! meta/manifest-only');
        expect(formatCheck(result)).toContain('1 warning(s)');
    });

    it('is still checked when it is all there is', () => {
        const root = built([TAGS[0]], {
            'dist/.well-known/chatic-app.json': JSON.stringify({ manifestVersion: 2, name: 'Quiz', permissions: [] }),
        });
        expect(rules(check({ root }))).toEqual([
            'manifest/version',
            'meta/manifest-only',
            'manifest/missing-permission',
        ]);
    });

    it('is ignored beside the tags, with a warning that it can go', () => {
        const root = built(TAGS, { 'public/.well-known/chatic-app.json': MANIFEST });
        const result = check({ root });
        expect(result.findings.map(finding => [finding.rule, finding.severity, finding.file])).toEqual([
            ['meta/manifest-ignored', 'warning', 'public/.well-known/chatic-app.json'],
        ]);
        expect(result.ok).toBe(true);
        expect(readDeclared(join(root, 'dist')).source).toBe('tags');
    });
});
