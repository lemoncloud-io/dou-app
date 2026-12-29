import { buildTheme, contrast, DEFAULT_THEME } from './buildTheme';
import { paintSkin, parseSkin } from './skin';

const skin = {
    format: 'dou-skin',
    version: 1,
    name: 'blackbean',
    label: 'Black bean',
    light: { background: '268 30% 98%', brand: '268 36% 30%' },
    dark: { background: '265 18% 9%', brand: '268 34% 40%' },
};

const valueOf = (css: string, token: string) => new RegExp(`--${token}:([^;]+);`).exec(css)?.[1] ?? '';

describe('parseSkin', () => {
    it('takes a skin file as it is', () => {
        expect(parseSkin(skin)).toEqual(skin);
    });

    it('takes a skin that sets one colour of one mode', () => {
        expect(parseSkin({ format: 'dou-skin', version: 1, name: 'a', dark: { brand: '0 0% 0%' } })).not.toBeNull();
    });

    it.each([0, 12, 20])('takes a corner of %s px, without any colour', radius => {
        expect(parseSkin({ format: 'dou-skin', version: 1, name: 'a', radius })).not.toBeNull();
    });

    it.each([
        ['nothing', null],
        ['a list', []],
        ['another format', { ...skin, format: 'css' }],
        ['a later version', { ...skin, version: 2 }],
        ['an unknown field', { ...skin, css: 'body{}' }],
        ['a reserved name', { ...skin, name: 'dark' }],
        ['a name with a space', { ...skin, name: 'black bean' }],
        ['a long label', { ...skin, label: 'x'.repeat(41) }],
        ['no colour at all', { format: 'dou-skin', version: 1, name: 'a', light: {} }],
        ['a corner past the limit', { ...skin, radius: 21 }],
        ['a negative corner', { ...skin, radius: -1 }],
        ['a corner that is not a whole number', { ...skin, radius: 7.5 }],
        ['a corner written as text', { ...skin, radius: '8px' }],
        ['an unknown knob', { ...skin, light: { border: '0 0% 0%' } }],
        ['a hex colour', { ...skin, light: { brand: '#ff0000' } }],
        ['a colour out of range', { ...skin, light: { brand: '400 10% 10%' } }],
        ['a colour that closes the rule', { ...skin, light: { brand: '0 0% 0%;}body{display:none' } }],
    ])('refuses %s', (_, value) => {
        expect(parseSkin(value)).toBeNull();
    });
});

describe('paintSkin', () => {
    const parsed = parseSkin(skin);
    if (!parsed) throw new Error('the skin above is valid');

    it('writes every token of the mode asked for', () => {
        const light = paintSkin(parsed, 'light');
        const dark = paintSkin(parsed, 'dark');
        expect(valueOf(light.css, 'background')).toBe('268 30% 98%');
        expect(valueOf(dark.css, 'background')).toBe('265 18% 9%');
        expect(dark.background).toBe('hsl(265 18% 9%)');
        for (const token of Object.keys(buildTheme(DEFAULT_THEME.dark, 'dark').tokens)) {
            expect(valueOf(dark.css, token)).not.toBe('');
        }
    });

    it('writes one corner for both modes, and none when the skin has none', () => {
        const round = { ...parsed, radius: 18 };
        expect(valueOf(paintSkin(round, 'light').css, 'radius')).toBe('18px');
        expect(valueOf(paintSkin(round, 'dark').css, 'radius')).toBe('18px');
        expect(paintSkin(parsed, 'light').css).not.toContain('--radius');
    });

    it('keeps the default of a colour the skin leaves out', () => {
        expect(valueOf(paintSkin(parsed, 'light').css, 'primary')).toBe(DEFAULT_THEME.light.primary);
    });

    it('moves body text the skin made unreadable', () => {
        const unreadable = { ...parsed, light: { background: '60 90% 90%', foreground: '60 80% 75%' } };
        const { css, warnings } = paintSkin(unreadable, 'light');
        expect(contrast(valueOf(css, 'foreground'), valueOf(css, 'background'))).toBeGreaterThanOrEqual(4.5);
        expect(warnings).toContainEqual(expect.objectContaining({ kind: 'adjusted', token: 'foreground' }));
    });
});
