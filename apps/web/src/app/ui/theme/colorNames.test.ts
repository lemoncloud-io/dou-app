import { readdirSync, readFileSync } from 'fs';
import { join, relative, resolve } from 'path';

const ROOT = resolve(__dirname, '../../../../../..');
const SOURCES = [
    'apps/web/src/app',
    'libs/design-system/assets/src',
    'libs/design-system/chat/mobile/src',
    'libs/design-system/components/mobile/src',
    'libs/design-system/patterns/mobile/src',
];
const PRIMITIVES = join(ROOT, 'libs/design-system/primitives/src');
const ALIASES = Object.fromEntries(
    [
        ...readFileSync(join(ROOT, 'libs/design-system/tokens/mobile/src/primitives.css'), 'utf8').matchAll(
            /--([\w-]+): var\(--([\w-]+)\);/g
        ),
    ].map(([, alias, token]) => [alias, token])
);
const UTILITY =
    'bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|fill|stroke|from|via|to|divide|outline|shadow|caret|placeholder|decoration|accent';
const NAMES = Object.keys(ALIASES)
    .sort((a, b) => b.length - a.length)
    .join('|');
const ALIAS_USE = new RegExp(`(?<![\\w-])(?:(?:${UTILITY})-|--)(${NAMES})(?![\\w-])`, 'g');

const filesUnder = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) return filesUnder(path);
        return /\.tsx?$/.test(entry.name) && !/\.(?:test|spec)\./.test(entry.name) ? [path] : [];
    });
const usesIn = (path: string): string[] =>
    [...readFileSync(path, 'utf8').matchAll(ALIAS_USE)].map(([, name]) => name ?? '');

describe('the colour names only the shared primitives use', () => {
    it('are not written in a mobile screen or component, which names the token itself', () => {
        const found = SOURCES.flatMap(source => filesUnder(join(ROOT, source)))
            .filter(path => path !== __filename)
            .flatMap(path => usesIn(path).map(name => `${relative(ROOT, path)}: ${name} is ${ALIASES[name]}`));
        expect(found).toEqual([]);
    });

    it('are each still used by a primitive', () => {
        const used = new Set(filesUnder(PRIMITIVES).flatMap(usesIn));
        expect(Object.keys(ALIASES).filter(name => !used.has(name))).toEqual([]);
    });
});
