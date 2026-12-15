const { hsl, blockKitColors, radius, motion } = require('../../src/tailwind.cjs');

const themeColors = {
    background: hsl('background'),
    foreground: hsl('foreground'),
    card: {
        DEFAULT: hsl('card'),
        foreground: hsl('card-foreground'),
    },
    muted: {
        DEFAULT: hsl('muted'),
        foreground: hsl('muted-foreground'),
    },
    glass: hsl('glass'),
    overlay: hsl('overlay'),
    label: hsl('label'),
    placeholder: hsl('placeholder'),
    border: {
        DEFAULT: hsl('border'),
        strong: hsl('border-strong'),
    },
    ring: hsl('ring'),
    'control-idle': hsl('control-idle'),
    brand: {
        DEFAULT: hsl('brand'),
        foreground: hsl('brand-foreground'),
        glyph: hsl('brand-glyph'),
    },
    primary: {
        DEFAULT: hsl('primary'),
        foreground: hsl('primary-foreground'),
        ink: hsl('primary-ink'),
    },
    'bubble-mine': {
        DEFAULT: hsl('bubble-mine'),
        foreground: hsl('bubble-mine-foreground'),
    },
    'bubble-other': {
        DEFAULT: hsl('bubble-other'),
        foreground: hsl('bubble-other-foreground'),
    },
    link: hsl('link'),
    destructive: {
        DEFAULT: hsl('destructive'),
        foreground: hsl('destructive-foreground'),
    },
    warning: {
        DEFAULT: hsl('warning'),
        foreground: hsl('warning-foreground'),
    },
    notice: {
        DEFAULT: hsl('notice'),
        foreground: hsl('notice-foreground'),
    },
    mention: hsl('mention'),
    toast: {
        DEFAULT: hsl('toast'),
        foreground: hsl('toast-foreground'),
        muted: hsl('toast-muted'),
        danger: hsl('toast-danger'),
    },
    'media-tile': {
        DEFAULT: hsl('media-tile'),
        foreground: hsl('media-tile-foreground'),
    },
    'glyph-photos': hsl('glyph-photos'),
    'glyph-camera': hsl('glyph-camera'),
    'glyph-files': hsl('glyph-files'),
};

const legacyColors = {
    surface: hsl('surface'),
    popover: {
        DEFAULT: hsl('popover'),
        foreground: hsl('popover-foreground'),
    },
    secondary: {
        DEFAULT: hsl('secondary'),
        foreground: hsl('secondary-foreground'),
    },
    accent: {
        DEFAULT: hsl('accent'),
        foreground: hsl('accent-foreground'),
    },
    input: hsl('input'),
    description: hsl('description'),
    'dialog-subtitle': hsl('dialog-subtitle'),
    'main-accent': hsl('main-accent'),
    'input-border': hsl('input-border'),
    'focus-border': hsl('focus-border'),
    hairline: hsl('hairline'),
    well: hsl('well'),
    'code-inline': hsl('code-inline'),
    verified: hsl('verified'),
    'point-blue': hsl('point-blue'),
    'point-pink': hsl('point-pink'),
    'point-orange': hsl('point-orange'),
    'alert-red': hsl('alert-red'),
    'chip-ink': hsl('chip-ink'),
    'chip-surface': hsl('chip-surface'),
    'chip-border': hsl('chip-border'),
    'tab-idle': hsl('tab-idle'),
    'action-soft': hsl('action-soft'),
    'notify-name': hsl('notify-name'),
    'notify-ink': hsl('notify-ink'),
    'notify-muted': hsl('notify-muted'),
    'brand-ink': hsl('brand-ink'),
    'avatar-ring': hsl('avatar-ring'),
    'avatar-stroke': hsl('avatar-stroke'),
    'control-surface': hsl('control-surface'),
    'nav-ink': hsl('nav-ink'),
    'glyph-green': hsl('glyph-green'),
    'glyph-indigo': hsl('glyph-indigo'),
    'glyph-cyan': hsl('glyph-cyan'),
    'tile-ring': hsl('tile-ring'),
};

const mobileColors = {
    ...blockKitColors,
    ...legacyColors,
    ...themeColors,
};

module.exports = { mobileColors, themeColors, legacyColors, radius, motion };
