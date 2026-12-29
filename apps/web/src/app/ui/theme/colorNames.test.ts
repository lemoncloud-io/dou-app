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
const RETIRED: Record<string, string> = {
    'action-soft': 'muted',
    'control-surface': 'muted',
    'chip-surface': 'muted',
    'avatar-ring': 'muted',
    description: 'muted-foreground',
    'dialog-subtitle': 'muted-foreground',
    'tab-idle': 'muted-foreground',
    'notify-name': 'foreground',
    'notify-ink': 'label',
    'notify-muted': 'muted-foreground',
    input: 'border',
    hairline: 'border',
    'chip-border': 'border',
    'avatar-stroke': 'border',
    'tile-ring': 'border-strong',
    'point-blue': 'link',
    verified: 'link',
    'alert-red': 'notice',
    'point-pink': 'notice',
    'point-orange': 'mention',
    'brand-ink': 'brand',
    'chip-ink': 'brand',
    'nav-ink': 'brand-glyph',
    'glyph-green': 'glyph-photos',
    'glyph-indigo': 'glyph-camera',
    'glyph-cyan': 'glyph-files',
    well: 'bk-well',
};
const TOKEN_OF = { ...RETIRED, ...ALIASES };
const UTILITY =
    'bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|fill|stroke|from|via|to|divide|outline|shadow|caret|placeholder|decoration|accent';
const NAMES = Object.keys(TOKEN_OF)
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

describe('the colour names a mobile file does not use', () => {
    it('are not written in a screen or component, which names the token itself', () => {
        const found = SOURCES.flatMap(source => filesUnder(join(ROOT, source)))
            .filter(path => path !== __filename)
            .flatMap(path => usesIn(path).map(name => `${relative(ROOT, path)}: ${name} is ${TOKEN_OF[name]}`));
        expect(found).toEqual([]);
    });

    it('stay in primitives.css only while a primitive uses them', () => {
        const used = new Set(filesUnder(PRIMITIVES).flatMap(usesIn));
        expect(Object.keys(ALIASES).filter(name => !used.has(name))).toEqual([]);
    });
});
