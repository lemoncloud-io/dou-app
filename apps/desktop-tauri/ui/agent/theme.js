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
        choice = 'default';
        mode = 'auto';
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
