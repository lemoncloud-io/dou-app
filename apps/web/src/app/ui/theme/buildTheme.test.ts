import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import fc from 'fast-check';

import {
    DEFAULT_THEME,
    DERIVED_TOKENS,
    MARK_MIN_CONTRAST,
    TEXT_MIN_CONTRAST,
    THEME_KNOBS,
    buildTheme,
    contrast,
    mergeThemeLayers,
    type ThemeKnobs,
    type ThemeMode,
    type ThemeToken,
} from './buildTheme';

type Tokens = Record<string, string>;

const tokensRoot = join(__dirname, '..', '..', '..', '..', '..', '..', 'libs', 'design-system', 'tokens');
const read = (...parts: string[]): string => readFileSync(join(tokensRoot, ...parts), 'utf8');

const files = {
    blockKit: read('src', 'blockKit.css'),
    light: read('mobile', 'src', 'light.css'),
    dark: read('mobile', 'src', 'dark.css'),
    primitives: read('mobile', 'src', 'primitives.css'),
};
const tailwindMap = read('mobile', 'src', 'tailwind.cjs');

const blockOf = (file: string, selector: string): string => {
    const start = file.indexOf(`${selector} {`);
    if (start < 0) return '';
    const open = file.indexOf('{', start);
    const close = file.indexOf('}', open);
    return file.slice(open + 1, close);
};

const declarations = (block: string): Tokens => {
    const tokens: Tokens = {};
    for (const [, name, value] of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
        if (name && value) tokens[name] = value.trim();
    }
    return tokens;
};

const rootOf = (file: string): Tokens => declarations(blockOf(file, ':root'));
const darkOf = (file: string): Tokens => declarations(blockOf(file, '.dark'));

const lightPage: Tokens = { ...rootOf(files.blockKit), ...rootOf(files.light), ...rootOf(files.primitives) };
const darkPage: Tokens = { ...lightPage, ...darkOf(files.blockKit), ...darkOf(files.dark) };
const pages: Record<ThemeMode, Tokens> = { light: lightPage, dark: darkPage };

const resolve = (page: Tokens, name: string, seen: string[] = []): string => {
    const value = page[name];
    if (value === undefined) throw new Error(`no --${name}`);
    if (seen.includes(name)) throw new Error(`--${name} refers to itself through ${seen.join(' → ')}`);
    const alias = value.match(/^var\(--([\w-]+)\)$/)?.[1];
    return alias ? resolve(page, alias, [...seen, name]) : value;
};

const ALL_TOKENS: ThemeToken[] = [...THEME_KNOBS, ...DERIVED_TOKENS];
const MODES: ThemeMode[] = ['light', 'dark'];

describe('mobile theme tokens in CSS', () => {
    it('defines every theme token in both the light and the dark block', () => {
        const light = rootOf(files.light);
        const dark = darkOf(files.dark);
        expect(ALL_TOKENS.filter(token => !(token in light))).toEqual([]);
        expect(ALL_TOKENS.filter(token => !(token in dark))).toEqual([]);
    });

    it.each(MODES)('matches buildTheme on the default knobs (%s)', mode => {
        const built = buildTheme(DEFAULT_THEME[mode], mode);
        const css = Object.fromEntries(ALL_TOKENS.map(token => [token, resolve(pages[mode], token)]));
        expect(css).toEqual(built.tokens);
        expect(built.warnings).toEqual([]);
    });

    it('builds every colour the mobile files write as a value', () => {
        const written = [rootOf(files.light), darkOf(files.dark), rootOf(files.primitives)].flatMap(tokens =>
            Object.entries(tokens)
                .filter(([, value]) => /^[\d.]+ [\d.]+% [\d.]+%$/.test(value))
                .map(([name]) => name)
        );
        expect(written.length).toBeGreaterThan(60);
        expect(written.filter(name => !(ALL_TOKENS as string[]).includes(name))).toEqual([]);
    });

    it.each(MODES)('resolves every primitive alias and every Tailwind colour (%s)', mode => {
        const primitives = Object.keys(rootOf(files.primitives));
        const tailwind = [...tailwindMap.matchAll(/hsl\('([\w-]+)'\)/g)].map(([, name]) => name ?? '');
        const unresolved = [...primitives, ...tailwind].filter(name => {
            try {
                resolve(pages[mode], name);
                return false;
            } catch {
                return true;
            }
        });
        expect(unresolved).toEqual([]);
    });

    it.each(MODES)('keeps Block Kit greys on the host and its colours on the builder values (%s)', mode => {
        const page = pages[mode];
        expect(resolve(page, 'bk-text')).toBe(resolve(page, 'foreground'));
        expect(resolve(page, 'bk-description')).toBe(resolve(page, 'muted-foreground'));
        expect(resolve(page, 'bk-hairline')).toBe(resolve(page, 'border'));
        expect(resolve(page, 'bk-link')).toBe(mode === 'light' ? '217 72% 38%' : '212 90% 72%');
        expect(resolve(page, 'bk-mention')).toBe(mode === 'light' ? '76 62% 27%' : '76 61% 48%');
    });
});

const TEXT_PAIRS: [string, string][] = [
    ['foreground', 'background'],
    ['foreground', 'card'],
    ['label', 'background'],
    ['label', 'card'],
    ['muted-foreground', 'background'],
    ['muted-foreground', 'card'],
    ['primary-ink', 'background'],
    ['primary-ink', 'card'],
    ['primary-ink', 'muted'],
    ['brand-foreground', 'brand'],
    ['primary-foreground', 'primary'],
    ['bubble-mine-foreground', 'bubble-mine'],
    ['bubble-other-foreground', 'bubble-other'],
    ['warning-foreground', 'warning'],
    ['toast-foreground', 'toast'],
    ['toast-muted', 'toast'],
    ['toast-danger', 'toast'],
    ['media-tile-foreground', 'media-tile'],
    ['bk-text', 'card'],
    ['bk-label', 'card'],
    ['bk-description', 'card'],
    ['bk-link', 'card'],
    ['bk-mention', 'card'],
];

const MARK_PAIRS: [string, string][] = [
    ['link', 'background'],
    ['link', 'card'],
    ['brand-glyph', 'background'],
    ['brand-glyph', 'muted'],
    ['destructive', 'background'],
    ['destructive-foreground', 'destructive'],
    ['notice-foreground', 'notice'],
    ['muted-foreground', 'muted'],
];

describe.each(MODES)('default %s theme contrast', mode => {
    const page = pages[mode];
    it.each(TEXT_PAIRS)(`%s on %s clears ${TEXT_MIN_CONTRAST}:1`, (fg, bg) => {
        expect(contrast(resolve(page, fg), resolve(page, bg))).toBeGreaterThanOrEqual(TEXT_MIN_CONTRAST);
    });
    it.each(MARK_PAIRS)(`%s on %s clears ${MARK_MIN_CONTRAST}:1`, (fg, bg) => {
        expect(contrast(resolve(page, fg), resolve(page, bg))).toBeGreaterThanOrEqual(MARK_MIN_CONTRAST);
    });
});

const hsl = fc
    .record({
        h: fc.integer({ min: -720, max: 720 }),
        s: fc.integer({ min: 0, max: 100 }),
        l: fc.integer({ min: 0, max: 100 }),
    })
    .map(({ h, s, l }) => `${h} ${s}% ${l}%`);

const surfaceHsl = fc
    .record({
        h: fc.integer({ min: 0, max: 359 }),
        s: fc.integer({ min: 0, max: 100 }),
        l: fc.oneof(fc.integer({ min: 0, max: 30 }), fc.integer({ min: 75, max: 100 })),
    })
    .map(({ h, s, l }) => `${h} ${s}% ${l}%`);

const shiftLightness = (value: string, by: number) => {
    const [h, s, l] = value.split(' ').map(part => parseFloat(part));
    return `${h} ${s}% ${Math.min(100, Math.max(0, l + by))}%`;
};

const knobsArb = fc
    .record({
        mode: fc.constantFrom<ThemeMode>('light', 'dark'),
        background: hsl,
        cardShift: fc.integer({ min: -8, max: 8 }),
        foreground: hsl,
        brand: hsl,
        brandGlyph: hsl,
        primary: hsl,
        link: hsl,
        destructive: hsl,
        warning: hsl,
        notice: hsl,
        toast: surfaceHsl,
        mediaTile: hsl,
        bubbleMine: fc.option(hsl, { nil: undefined }),
        bubbleOther: fc.option(hsl, { nil: undefined }),
    })
    .map(v => ({
        mode: v.mode,
        knobs: {
            ...DEFAULT_THEME[v.mode],
            background: v.background,
            card: shiftLightness(v.background, v.cardShift),
            foreground: v.foreground,
            brand: v.brand,
            'brand-glyph': v.brandGlyph,
            primary: v.primary,
            link: v.link,
            destructive: v.destructive,
            warning: v.warning,
            notice: v.notice,
            toast: v.toast,
            'media-tile': v.mediaTile,
            'bubble-mine': v.bubbleMine,
            'bubble-other': v.bubbleOther,
        } satisfies ThemeKnobs,
    }));

describe('buildTheme on any knobs', () => {
    it('keeps text and marks readable whatever the knobs are', () => {
        fc.assert(
            fc.property(knobsArb, ({ mode, knobs }) => {
                const { tokens } = buildTheme(knobs, mode);
                const ratio = (fg: ThemeToken, bg: ThemeToken) => contrast(tokens[fg], tokens[bg]);
                for (const fg of ['foreground', 'label', 'muted-foreground', 'primary-ink'] as const) {
                    if (fg === 'primary-ink' && mode === 'dark') continue;
                    const reachable = Math.max(
                        ...['0 0% 0%', '0 0% 100%'].map(c =>
                            Math.min(contrast(c, tokens.background), contrast(c, tokens.card))
                        )
                    );
                    for (const bg of ['background', 'card'] as const) {
                        if (bg === 'background' || reachable >= TEXT_MIN_CONTRAST + 0.5) {
                            expect(ratio(fg, bg)).toBeGreaterThanOrEqual(TEXT_MIN_CONTRAST);
                        }
                    }
                }
                const furthest =
                    contrast('0 0% 0%', tokens.background) >= contrast('0 0% 100%', tokens.background)
                        ? '0 0% 0%'
                        : '0 0% 100%';
                expect(ratio('muted-foreground', 'muted')).toBeGreaterThanOrEqual(
                    Math.min(MARK_MIN_CONTRAST, contrast(furthest, tokens.muted))
                );
                const bestOnBubble = Math.max(
                    contrast('0 0% 100%', tokens['bubble-mine']),
                    contrast('220 20% 10%', tokens['bubble-mine'])
                );
                expect(ratio('bubble-mine-foreground', 'bubble-mine')).toBeGreaterThanOrEqual(
                    Math.min(TEXT_MIN_CONTRAST, bestOnBubble)
                );
                expect(ratio('toast-foreground', 'toast')).toBeGreaterThanOrEqual(MARK_MIN_CONTRAST);
                expect(ratio('toast-muted', 'toast')).toBeGreaterThanOrEqual(TEXT_MIN_CONTRAST);
                expect(ratio('toast-danger', 'toast')).toBeGreaterThanOrEqual(TEXT_MIN_CONTRAST);
                expect(ratio('link', 'background')).toBeGreaterThanOrEqual(MARK_MIN_CONTRAST);
                expect(ratio('brand-glyph', 'background')).toBeGreaterThanOrEqual(MARK_MIN_CONTRAST);
                expect(ratio('destructive', 'background')).toBeGreaterThanOrEqual(MARK_MIN_CONTRAST);
                const fills: [ThemeToken, ThemeToken][] = [
                    ['brand-foreground', 'brand'],
                    ['primary-foreground', 'primary'],
                    ['bubble-mine-foreground', 'bubble-mine'],
                    ['bubble-other-foreground', 'bubble-other'],
                    ['destructive-foreground', 'destructive'],
                    ['warning-foreground', 'warning'],
                    ['notice-foreground', 'notice'],
                    ['media-tile-foreground', 'media-tile'],
                ];
                for (const [fg, bg] of fills) expect(ratio(fg, bg)).toBeGreaterThanOrEqual(MARK_MIN_CONTRAST);
            })
        );
    });

    it('reports every knob it moved, and moves nothing it does not report', () => {
        fc.assert(
            fc.property(knobsArb, ({ mode, knobs }) => {
                const { tokens, warnings } = buildTheme(knobs, mode);
                const moved = (['foreground', 'brand-glyph', 'link', 'destructive'] as const).filter(
                    knob => tokens[knob] !== knobs[knob]
                );
                const reported = warnings.flatMap(w => (w.kind === 'adjusted' ? [w.token] : []));
                expect(reported.sort()).toEqual([...moved].sort());
            })
        );
    });

    it('follows brand with the bubble and muted with the other bubble until a layer sets them', () => {
        const { tokens } = buildTheme({ ...DEFAULT_THEME.light, brand: '150 60% 30%' }, 'light');
        expect(tokens['bubble-mine']).toBe('150 60% 30%');
        expect(tokens['bubble-other']).toBe(tokens.muted);
        const own = buildTheme({ ...DEFAULT_THEME.light, brand: '150 60% 30%', 'bubble-mine': '0 0% 20%' }, 'light');
        expect(own.tokens['bubble-mine']).toBe('0 0% 20%');
        expect(own.tokens.brand).toBe('150 60% 30%');
    });

    it('warns when a signal colour sits on top of the brand', () => {
        const { warnings } = buildTheme({ ...DEFAULT_THEME.light, brand: '355 80% 60%' }, 'light');
        expect(warnings).toContainEqual({ kind: 'signal-close', token: 'notice', other: 'brand' });
        expect(warnings).toContainEqual({ kind: 'signal-close', token: 'destructive', other: 'brand' });
    });
});

describe('mergeThemeLayers', () => {
    it('lets a later layer win, per mode, and fills the rest from the default preset', () => {
        fc.assert(
            fc.property(
                fc.array(
                    fc.record({
                        light: fc.option(fc.dictionary(fc.constantFrom(...THEME_KNOBS), hsl), { nil: undefined }),
                        dark: fc.option(fc.dictionary(fc.constantFrom(...THEME_KNOBS), hsl), { nil: undefined }),
                    }),
                    { maxLength: 4 }
                ),
                fc.constantFrom<ThemeMode>('light', 'dark'),
                (layers, mode) => {
                    const merged = mergeThemeLayers(mode, ...layers);
                    for (const knob of THEME_KNOBS) {
                        const setters = layers.filter(layer => layer[mode]?.[knob] !== undefined);
                        const last = setters[setters.length - 1];
                        const expected = last ? last[mode]?.[knob] : DEFAULT_THEME[mode][knob];
                        expect(merged[knob]).toBe(expected);
                    }
                }
            )
        );
    });
});

describe('the lime in light mode', () => {
    const LIME = '76 87% 49%';

    it('fills with the lime primary and puts the dark ink on it', () => {
        expect(resolve(pages.light, 'primary')).toBe(LIME);
        expect(DEFAULT_THEME.light.primary).toBe(LIME);
        expect(resolve(pages.light, 'primary-foreground')).toBe('220 20% 10%');
        expect(tailwindMap).toMatch(/primary:\s*\{\s*DEFAULT: hsl\('primary'\)/);
    });

    it('keeps the lime ink for text and does not hand it to the accent fills', () => {
        expect(resolve(pages.light, 'primary-ink')).toBe('76 93% 24%');
        expect(resolve(pages.light, 'main-accent')).toBe('76 93% 39%');
        expect(resolve(pages.light, 'main-accent')).not.toBe(resolve(pages.light, 'primary-ink'));
        expect(rootOf(files.primitives)).not.toHaveProperty('main-accent');
    });

    it('leaves dark mode as it was', () => {
        expect(resolve(pages.dark, 'primary')).toBe(LIME);
        expect(resolve(pages.dark, 'primary-ink')).toBe(LIME);
        expect(resolve(pages.dark, 'main-accent')).toBe(LIME);
    });
});
