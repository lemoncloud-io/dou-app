export type ThemeMode = 'light' | 'dark';

export const THEME_KNOBS = [
    'background',
    'card',
    'foreground',
    'brand',
    'brand-glyph',
    'primary',
    'bubble-mine',
    'bubble-other',
    'link',
    'destructive',
    'warning',
    'notice',
    'mention',
    'toast',
    'media-tile',
    'glyph-photos',
    'glyph-camera',
    'glyph-files',
] as const;

export type ThemeKnob = (typeof THEME_KNOBS)[number];

export const DERIVED_TOKENS = [
    'muted',
    'glass',
    'overlay',
    'label',
    'muted-foreground',
    'placeholder',
    'border',
    'border-strong',
    'ring',
    'control-idle',
    'brand-foreground',
    'primary-foreground',
    'primary-ink',
    'main-accent',
    'code-inline',
    'bubble-mine-foreground',
    'bubble-other-foreground',
    'destructive-foreground',
    'warning-foreground',
    'notice-foreground',
    'toast-foreground',
    'toast-muted',
    'toast-danger',
    'media-tile-foreground',
    'bk-well',
] as const;

export type DerivedToken = (typeof DERIVED_TOKENS)[number];
export type ThemeToken = ThemeKnob | DerivedToken;
export type ThemeTokens = Record<ThemeToken, string>;

type BaseKnob = Exclude<ThemeKnob, 'bubble-mine' | 'bubble-other'>;
export type ThemeKnobs = Record<BaseKnob, string> & Partial<Record<'bubble-mine' | 'bubble-other', string>>;
export type ThemeLayer = Partial<Record<ThemeMode, Partial<Record<ThemeKnob, string>>>>;

export const DEFAULT_THEME: Record<ThemeMode, ThemeKnobs> = {
    light: {
        background: '0 0% 100%',
        card: '0 0% 100%',
        foreground: '220 20% 10%',
        brand: '217 63% 17%',
        'brand-glyph': '217 63% 17%',
        primary: '76 87% 49%',
        link: '215 90% 56%',
        destructive: '0 84% 60%',
        warning: '38 92% 50%',
        notice: '350 100% 62%',
        mention: '35 100% 50%',
        toast: '220 5% 24%',
        'media-tile': '220 5% 24%',
        'glyph-photos': '135 59% 49%',
        'glyph-camera': '241 61% 59%',
        'glyph-files': '199 78% 55%',
    },
    dark: {
        background: '0 0% 11%',
        card: '0 0% 14%',
        foreground: '0 0% 98%',
        brand: '215 50% 40%',
        'brand-glyph': '215 48% 78%',
        primary: '76 87% 49%',
        link: '215 90% 68%',
        destructive: '0 72% 62%',
        warning: '43 90% 55%',
        notice: '350 100% 62%',
        mention: '35 100% 55%',
        toast: '220 5% 24%',
        'media-tile': '220 5% 24%',
        'glyph-photos': '135 59% 49%',
        'glyph-camera': '241 61% 59%',
        'glyph-files': '199 78% 55%',
    },
};

export const TEXT_MIN_CONTRAST = 4.5;
export const MARK_MIN_CONTRAST = 3;

export type ThemeWarning =
    | { kind: 'adjusted'; token: ThemeKnob; from: string; to: string }
    | { kind: 'signal-close'; token: ThemeKnob; other: ThemeKnob };

export interface BuiltTheme {
    tokens: ThemeTokens;
    warnings: ThemeWarning[];
}

interface Hsl {
    h: number;
    s: number;
    l: number;
}

const parse = (value: string): Hsl => {
    const [h = 0, s = 0, l = 0] = value
        .trim()
        .split(/\s+/)
        .map(part => parseFloat(part));
    return { h: ((h % 360) + 360) % 360, s, l };
};

const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(max, n));

const format = ({ h, s, l }: Hsl): string =>
    `${Math.round(h)} ${Math.round(clamp(s, 0, 100))}% ${Math.round(clamp(l, 0, 100))}%`;

const luminance = (value: string): number => {
    const { h, s, l } = parse(value);
    const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
    const channel = (n: number) => {
        const k = (n + h / 30) % 12;
        const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
};

export const contrast = (a: string, b: string): number => {
    const [x, y] = [luminance(a), luminance(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const WHITE = '0 0% 100%';
const BLACK = '0 0% 0%';
const INK = '220 20% 10%';

const clears = (value: string, grounds: string[], min: number): boolean =>
    grounds.every(ground => contrast(value, ground) >= min);

const fit = (value: string, grounds: string[], min: number, fills: string[] = []): string => {
    const readable = (candidate: string) =>
        clears(candidate, grounds, min) && clears(candidate, fills, MARK_MIN_CONTRAST);
    if (readable(value)) return value;
    const [ground = WHITE] = grounds;
    const step = contrast(BLACK, ground) >= contrast(WHITE, ground) ? -1 : 1;
    const color = parse(format(parse(value)));
    for (let l = color.l; l >= 0 && l <= 100; l += step) {
        const candidate = format({ ...color, l });
        if (readable(candidate)) return candidate;
    }
    return step < 0 ? format({ ...color, l: 0 }) : format({ ...color, l: 100 });
};

const onFill = (fill: string, light = WHITE, dark = INK, min = MARK_MIN_CONTRAST): string => {
    if (contrast(light, fill) >= min) return light;
    return contrast(dark, fill) >= contrast(light, fill) ? dark : light;
};

const onGround = (ground: string, preferred: string): string =>
    contrast(preferred, ground) >= TEXT_MIN_CONTRAST ? preferred : onFill(ground);

interface ModeSteps {
    muted: number;
    well: number;
    border: number;
    borderStrong: number;
    label: number;
    mutedForeground: number;
    placeholder: number;
    ring: number;
    controlIdle: number;
}

const STEPS: Record<ThemeMode, ModeSteps> = {
    light: {
        muted: -5,
        well: -4,
        border: -9,
        borderStrong: -12,
        label: 0.28,
        mutedForeground: 0.44,
        placeholder: 0.71,
        ring: 0.09,
        controlIdle: 0.79,
    },
    dark: {
        muted: 9,
        well: 5,
        border: 14,
        borderStrong: 24,
        label: 0.22,
        mutedForeground: 0.37,
        placeholder: 0.57,
        ring: 0.165,
        controlIdle: 0.637,
    },
};

const surface = (ground: Hsl, ink: Hsl, dl: number, saturation: number): string =>
    format({ h: ink.h, s: ink.s * saturation, l: ground.l + dl });

const mix = (ink: Hsl, ground: Hsl, t: number, saturation: number): string =>
    format({ h: ink.h, s: ink.s * saturation, l: ink.l + (ground.l - ink.l) * t });

const CODE_INK: Record<ThemeMode, string> = { light: '20 90% 36%', dark: '32 80% 54%' };

const hueDistance = (a: number, b: number): number => {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
};

const tooClose = (a: string, b: string): boolean => {
    const [x, y] = [parse(a), parse(b)];
    return x.s >= 30 && y.s >= 30 && hueDistance(x.h, y.h) < 25 && Math.abs(x.l - y.l) < 12;
};

const SIGNALS: ThemeKnob[] = ['destructive', 'notice'];
const IDENTITY: ThemeKnob[] = ['brand', 'primary', 'bubble-mine'];

export const mergeThemeLayers = (mode: ThemeMode, ...layers: ThemeLayer[]): ThemeKnobs => {
    const merged: ThemeKnobs = { ...DEFAULT_THEME[mode] };
    for (const layer of layers) {
        const values = layer[mode];
        if (!values) continue;
        for (const knob of THEME_KNOBS) {
            const value = values[knob];
            if (value !== undefined) merged[knob] = value;
        }
    }
    return merged;
};

export const buildTheme = (knobs: ThemeKnobs, mode: ThemeMode): BuiltTheme => {
    const warnings: ThemeWarning[] = [];
    const steps = STEPS[mode];
    const adjust = (token: ThemeKnob, value: string, grounds: string[], min: number): string => {
        const fitted = fit(value, grounds, min);
        if (fitted !== value) warnings.push({ kind: 'adjusted', token, from: value, to: fitted });
        return fitted;
    };

    const background = knobs.background;
    const card = knobs.card;
    const foreground = adjust('foreground', knobs.foreground, [background, card], TEXT_MIN_CONTRAST);
    const ground = parse(background);
    const ink = parse(foreground);

    const muted = surface(ground, ink, steps.muted, 0.5);
    const brand = knobs.brand;
    const primary = knobs.primary;
    const bubbleMine = knobs['bubble-mine'] ?? brand;
    const bubbleOther = knobs['bubble-other'] ?? muted;
    const toast = knobs.toast;
    const toastForeground = onFill(toast, '210 6% 96%');
    const destructive = adjust('destructive', knobs.destructive, [background], MARK_MIN_CONTRAST);
    const primaryHsl = parse(primary);
    const deepPrimary = format({ h: primaryHsl.h, s: primaryHsl.s + 6, l: primaryHsl.l - 10 });

    const tokens: ThemeTokens = {
        background,
        card,
        foreground,
        brand,
        'brand-glyph': adjust('brand-glyph', knobs['brand-glyph'], [background, muted], MARK_MIN_CONTRAST),
        primary,
        'bubble-mine': bubbleMine,
        'bubble-other': bubbleOther,
        link: adjust('link', knobs.link, [background, card], MARK_MIN_CONTRAST),
        destructive,
        warning: knobs.warning,
        notice: knobs.notice,
        mention: knobs.mention,
        toast,
        'media-tile': knobs['media-tile'],
        'glyph-photos': knobs['glyph-photos'],
        'glyph-camera': knobs['glyph-camera'],
        'glyph-files': knobs['glyph-files'],
        muted,
        glass: background,
        overlay: mode === 'light' ? foreground : format({ ...ground, l: 0 }),
        label: fit(mix(ink, ground, steps.label, 0.2), [background, card], TEXT_MIN_CONTRAST),
        'muted-foreground': fit(mix(ink, ground, steps.mutedForeground, 0.5), [background, card], TEXT_MIN_CONTRAST, [
            muted,
        ]),
        placeholder: mix(ink, ground, steps.placeholder, 0.2),
        border: surface(ground, ink, steps.border, 0.75),
        'border-strong': surface(ground, ink, steps.borderStrong, 0.25),
        ring: mix(ink, ground, steps.ring, 1.5),
        'control-idle': mix(ink, ground, steps.controlIdle, 0.15),
        'brand-foreground': onFill(brand),
        'primary-foreground': onFill(primary),
        'primary-ink': mode === 'light' ? fit(deepPrimary, [background, card, muted], TEXT_MIN_CONTRAST) : primary,
        'main-accent': mode === 'light' ? deepPrimary : primary,
        'code-inline': fit(CODE_INK[mode], [background, bubbleOther], TEXT_MIN_CONTRAST),
        'bubble-mine-foreground': onFill(bubbleMine, WHITE, INK, TEXT_MIN_CONTRAST),
        'bubble-other-foreground': onGround(bubbleOther, foreground),
        'destructive-foreground': onFill(destructive),
        'warning-foreground': onFill(knobs.warning),
        'notice-foreground': onFill(knobs.notice),
        'toast-foreground': toastForeground,
        'toast-muted': fit(
            format({
                h: parse(toast).h,
                s: parse(toast).s * 0.6,
                l: parse(toastForeground).l + (parse(toast).l - parse(toastForeground).l) * 0.208,
            }),
            [toast],
            TEXT_MIN_CONTRAST
        ),
        'toast-danger': fit(
            format({ h: parse(destructive).h, s: 100, l: parse(destructive).l }),
            [toast],
            TEXT_MIN_CONTRAST
        ),
        'media-tile-foreground': onFill(knobs['media-tile'], '240 4% 92%'),
        'bk-well': surface(ground, ink, steps.well, 0.25),
    };

    for (const signal of SIGNALS) {
        for (const other of IDENTITY) {
            const value = other === 'bubble-mine' ? bubbleMine : tokens[other];
            if (tooClose(tokens[signal], value)) warnings.push({ kind: 'signal-close', token: signal, other });
        }
    }

    return { tokens, warnings };
};
