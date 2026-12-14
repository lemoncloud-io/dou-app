(() => {
    const PALETTES = [
        'default',
        'dracula',
        'tokyo-night',
        'forest',
        'one-dark',
        'nord',
        'catppuccin',
        'solarized',
        'contrast',
    ];
    const MODES = ['auto', 'light', 'dark'];
    const KEYS = {
        palette: ['dou-studio-palette', 'dou-agent-theme'],
        mode: ['dou-studio-mode', 'dou-agent-mode'],
    };
    const read = (keys, allowed, fallback) => {
        try {
            for (const key of keys) {
                const value = localStorage.getItem(key);
                if (allowed.includes(value)) return value;
            }
        } catch {
            return fallback;
        }
        return fallback;
    };
    const write = (key, value) => {
        try {
            localStorage.setItem(key, value);
            return true;
        } catch {
            return false;
        }
    };
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const resolve = () => {
        const mode = root.dataset.mode || 'auto';
        root.dataset.scheme = mode === 'auto' ? (media.matches ? 'dark' : 'light') : mode;
    };
    const palette = read(KEYS.palette, PALETTES, 'default');
    const mode = read(KEYS.mode, MODES, 'auto');
    root.dataset.theme = palette;
    root.dataset.mode = mode;
    write(KEYS.palette[0], palette);
    write(KEYS.mode[0], mode);
    resolve();
    media.addEventListener('change', resolve);
    window.douStudioTheme = {
        palettes: PALETTES,
        modes: MODES,
        palette: () => root.dataset.theme,
        mode: () => root.dataset.mode,
        scheme: () => root.dataset.scheme,
        setPalette: value => {
            if (!PALETTES.includes(value)) return;
            root.dataset.theme = value;
            write(KEYS.palette[0], value);
        },
        setMode: value => {
            if (!MODES.includes(value)) return;
            root.dataset.mode = value;
            write(KEYS.mode[0], value);
            resolve();
        },
        onChange: listener => media.addEventListener('change', listener),
    };
})();
