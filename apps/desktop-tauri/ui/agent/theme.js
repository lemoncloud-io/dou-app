// Runs before the stylesheet paints: puts the saved palette and mode on <html> so the window never flashes another one.
// data-theme is the palette, data-scheme is light or dark; mode 'auto' follows the OS and keeps following it.
(() => {
    const THEMES = [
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
    let choice = 'default';
    let mode = 'auto';
    try {
        const saved = localStorage.getItem('dou-agent-theme');
        if (THEMES.includes(saved)) choice = saved;
        const savedMode = localStorage.getItem('dou-agent-mode');
        if (MODES.includes(savedMode)) mode = savedMode;
    } catch {
        // Storage can be off; the default palette and the system mode stay.
    }
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const resolve = () => {
        const current = root.dataset.mode || 'auto';
        root.dataset.scheme = current === 'auto' ? (media.matches ? 'dark' : 'light') : current;
    };
    root.dataset.theme = choice;
    root.dataset.mode = mode;
    resolve();
    media.addEventListener('change', resolve);
    window.douResolveScheme = resolve;
})();
