const hsl = token => `hsl(var(--${token}))`;

const blockKitColors = {
    'bk-link': hsl('bk-link'),
    'bk-mention': hsl('bk-mention'),
    'bk-code': hsl('bk-code'),
    'bk-text': hsl('bk-text'),
    'bk-label': hsl('bk-label'),
    'bk-description': hsl('bk-description'),
    'bk-hairline': hsl('bk-hairline'),
    'bk-well': hsl('bk-well'),
};

const commonColors = {
    ...blockKitColors,
    border: hsl('border'),
    input: hsl('input'),
    ring: hsl('ring'),
    background: hsl('background'),
    foreground: hsl('foreground'),
    primary: {
        DEFAULT: hsl('primary'),
        foreground: hsl('primary-foreground'),
        ink: hsl('primary-ink'),
    },
    link: hsl('link'),
    secondary: {
        DEFAULT: hsl('secondary'),
        foreground: hsl('secondary-foreground'),
    },
    destructive: {
        DEFAULT: hsl('destructive'),
        foreground: hsl('destructive-foreground'),
    },
    muted: {
        DEFAULT: hsl('muted'),
        foreground: hsl('muted-foreground'),
    },
    accent: {
        DEFAULT: hsl('accent'),
        foreground: hsl('accent-foreground'),
    },
    popover: {
        DEFAULT: hsl('popover'),
        foreground: hsl('popover-foreground'),
    },
    card: {
        DEFAULT: hsl('card'),
        foreground: hsl('card-foreground'),
    },
    label: hsl('label'),
    placeholder: hsl('placeholder'),
    description: hsl('description'),
    surface: hsl('surface'),
    'main-accent': hsl('main-accent'),
    'input-border': hsl('input-border'),
    'focus-border': hsl('focus-border'),
    toast: {
        DEFAULT: hsl('toast'),
        foreground: hsl('toast-foreground'),
        muted: hsl('toast-muted'),
        danger: hsl('toast-danger'),
    },
    'dialog-subtitle': hsl('dialog-subtitle'),
    'bubble-mine': {
        DEFAULT: hsl('bubble-mine'),
        foreground: hsl('bubble-mine-foreground'),
    },
    'bubble-other': {
        DEFAULT: hsl('bubble-other'),
        foreground: hsl('bubble-other-foreground'),
    },
    'badge-unread': {
        DEFAULT: hsl('badge-unread'),
        foreground: hsl('badge-unread-foreground'),
    },
    'badge-member': hsl('badge-member'),
    'tab-active': hsl('tab-active'),
    'tab-inactive': hsl('tab-inactive'),
    overlay: hsl('overlay'),
    hairline: hsl('hairline'),
    well: hsl('well'),
    'code-inline': hsl('code-inline'),
};

const radius = {
    lg: 'var(--radius)',
    md: 'calc(var(--radius) - 2px)',
    sm: 'calc(var(--radius) - 4px)',
};

const motionDurationMs = {
    fast: 150,
    base: 220,
    slow: 320,
};

const motionEasing = {
    standard: 'cubic-bezier(0, 0, 0.2, 1)',
    emphasized: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
    sheet: 'cubic-bezier(0.32, 0.72, 0, 1)',
};

const toVars = (values, prefix) =>
    Object.fromEntries(Object.keys(values).map(name => [name, `var(--${prefix}-${name})`]));

const motion = {
    transitionDuration: toVars(motionDurationMs, 'motion-duration'),
    transitionTimingFunction: toVars(motionEasing, 'motion-ease'),
};

module.exports = { hsl, blockKitColors, commonColors, radius, motionDurationMs, motionEasing, motion };
