import { buildTheme, mergeThemeLayers, THEME_KNOBS } from './buildTheme';

import type { ThemeKnob, ThemeLayer, ThemeMode, ThemeWarning } from './buildTheme';

export const SKIN_FORMAT = 'dou-skin';
export const SKIN_VERSION = 1;

export interface Skin extends ThemeLayer {
    format: typeof SKIN_FORMAT;
    version: typeof SKIN_VERSION;
    name: string;
    label?: string;
    radius?: number;
}

export interface PaintedSkin {
    css: string;
    background: string;
    warnings: ThemeWarning[];
}

const FIELDS = new Set(['format', 'version', 'name', 'label', 'radius', 'light', 'dark']);
const RESERVED_NAMES = new Set(['light', 'dark', 'none']);
const LABEL_MAX = 40;
const RADIUS_MAX = 20;
const HSL = /^(\d{1,3}(?:\.\d+)?) (\d{1,3}(?:\.\d+)?)% (\d{1,3}(?:\.\d+)?)%$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isColor = (value: unknown): value is string => {
    const parts = typeof value === 'string' ? HSL.exec(value) : null;
    return parts !== null && Number(parts[1]) <= 360 && Number(parts[2]) <= 100 && Number(parts[3]) <= 100;
};

const isRadius = (value: unknown): value is number =>
    Number.isInteger(value) && Number(value) >= 0 && Number(value) <= RADIUS_MAX;

const isKnob = (name: string): name is ThemeKnob => (THEME_KNOBS as readonly string[]).includes(name);

const isPalette = (value: unknown): boolean =>
    value === undefined ||
    (isRecord(value) && Object.entries(value).every(([name, color]) => isKnob(name) && isColor(color)));

export const parseSkin = (value: unknown): Skin | null => {
    if (!isRecord(value) || !Object.keys(value).every(field => FIELDS.has(field))) return null;
    const { format, version, name, label, radius, light, dark } = value;
    if (format !== SKIN_FORMAT || version !== SKIN_VERSION) return null;
    if (typeof name !== 'string' || !/^[a-z0-9-]{1,32}$/.test(name) || RESERVED_NAMES.has(name)) return null;
    if (label !== undefined && (typeof label !== 'string' || [...label].length > LABEL_MAX)) return null;
    if (radius !== undefined && !isRadius(radius)) return null;
    if (!isPalette(light) || !isPalette(dark)) return null;
    if (radius === undefined && Object.keys({ ...(light as object), ...(dark as object) }).length === 0) return null;
    return value as unknown as Skin;
};

export const paintSkin = (skin: Skin, mode: ThemeMode): PaintedSkin => {
    const { tokens, warnings } = buildTheme(mergeThemeLayers(mode, skin), mode);
    const body = Object.entries(tokens)
        .map(([name, color]) => `--${name}:${color};`)
        .join('');
    const radius = skin.radius === undefined ? '' : `--radius:${skin.radius}px;`;
    return { css: `html:root{${body}${radius}}`, background: `hsl(${tokens.background})`, warnings };
};
