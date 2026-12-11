const DEPLOY_SHARED = [/^libs\//, /^assets\//];

const appConfig = (app, extra) => ({
    app,
    packagePath: `apps/${app}/package.json`,
    scopes: [app],
    paths: [
        new RegExp(`^apps/${app}/src/`),
        new RegExp(`^apps/${app}/index\\.html$`),
        new RegExp(`^apps/${app}/vite\\.config\\.mts$`),
        new RegExp(`^apps/${app}/project\\.json$`),
        new RegExp(`^apps/${app}/tsconfig[^/]*\\.json$`),
        new RegExp(`^apps/${app}/tailwind\\.config\\.js$`),
        new RegExp(`^apps/${app}/postcss\\.config\\.js$`),
        ...extra.paths,
        ...DEPLOY_SHARED,
    ],
    envPrefix: extra.envPrefix,
    label: extra.label,
    title: extra.title,
    urls: extra.urls,
});

const APPS = {
    web: appConfig('web', {
        paths: [/^apps\/web\/public\//],
        envPrefix: 'WEB',
        label: '웹',
        title: 'DoU Web',
        urls: { dev: 'https://dou-dev.chatic.io/', prod: 'https://dou.chatic.io/' },
    }),
    'desktop-web': appConfig('desktop-web', {
        paths: [],
        envPrefix: 'WEB',
        label: '데스크톱',
        title: 'DoU Desktop Web',
        urls: { dev: 'https://desktop.dou-dev.chatic.io/', prod: 'https://desktop.dou.chatic.io/' },
    }),
    'block-kit-builder': appConfig('block-kit-builder', {
        paths: [/^scripts\/noindex-dev-build\.mjs$/],
        envPrefix: '',
        label: '블록킷 빌더',
        title: 'DoU Block Kit Builder',
        urls: { dev: 'https://block-kit-dev.chatic.io/', prod: 'https://block-kit.chatic.io/' },
    }),
};

const APP_NAMES = Object.keys(APPS);
const ENVS = ['dev', 'prod'];

function appOf(name) {
    const config = APPS[name];
    if (!config) throw new Error(`unknown web app "${name}" (expected one of ${APP_NAMES.join(', ')})`);
    return config;
}

function touchesApp(app, files) {
    const { paths } = appOf(app);
    return files.some(file => paths.some(pattern => pattern.test(file)));
}

module.exports = { APPS, APP_NAMES, ENVS, appOf, touchesApp };
