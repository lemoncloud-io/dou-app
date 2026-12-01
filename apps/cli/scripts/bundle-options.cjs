const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseEnv } = require('node:util');

const FCM_KEYS = [
    'VITE_FCM_API_KEY',
    'VITE_FCM_PROJECT_ID',
    'VITE_FCM_SENDER_ID',
    'VITE_FCM_APP_ID',
    'VITE_FCM_PACKAGE',
];

const fcmDefine = env => {
    if (!FCM_KEYS.every(name => env[name])) return {};
    const values = Object.fromEntries(FCM_KEYS.map(name => [name, env[name]]));
    return { 'process.env.DOU_BUILD_FCM': JSON.stringify(JSON.stringify(values)) };
};

const PRESET_KEYS = [
    'VITE_ENV',
    'VITE_PROJECT',
    'VITE_REGION',
    'VITE_HOST',
    'VITE_OAUTH_ENDPOINT',
    'VITE_SOCIAL_OAUTH_ENDPOINT',
    'VITE_BACKEND_ENDPOINT',
    'VITE_WS_ENDPOINT',
    'VITE_DOU_ENDPOINT',
    'VITE_ARCHIVE_ENDPOINT',
    'VITE_IAP_ENDPOINT',
    'VITE_WEBVIEW_BASE_URL',
];

const PRESET_FILES = { prod: 'DOU_PRESET_PROD_ENV_FILE', dev: 'DOU_PRESET_DEV_ENV_FILE' };

const presetOf = path => {
    const values = parseEnv(readFileSync(path, 'utf8'));
    return Object.fromEntries(PRESET_KEYS.filter(name => values[name]).map(name => [name, values[name]]));
};

const presetDefine = env => {
    const presets = Object.fromEntries(
        Object.entries(PRESET_FILES)
            .filter(([, variable]) => env[variable])
            .map(([stage, variable]) => [stage, presetOf(env[variable])])
    );
    if (Object.keys(presets).length === 0) return {};
    return { 'process.env.DOU_BUILD_PRESETS': JSON.stringify(JSON.stringify(presets)) };
};

const versionDefine = env =>
    env.DOU_VERSION ? { 'process.env.DOU_BUILD_VERSION': JSON.stringify(env.DOU_VERSION) } : {};

const protoTexts = (directory, name, seen = new Set()) => {
    if (seen.has(name)) return [];
    seen.add(name);
    const text = readFileSync(join(directory, name), 'utf8');
    const imports = [...text.matchAll(/^import\s+"([^"]+)";/gm)].map(match => match[1]);
    return [...imports.flatMap(imported => protoTexts(directory, imported, seen)), text];
};

const PROTO_LOAD = /\b(?:protobuf\.)?load\(\s*path\.(?:resolve|join)\(\s*__dirname\s*,\s*'([\w.-]+\.proto)'\s*\)\s*\)/g;
const RECEIVER_FILE = /[\\/]@liamcottle[\\/]push-receiver[\\/]src[\\/].+\.js$/;

const inlineLoads = (source, directory) =>
    source.replace(PROTO_LOAD, (_match, name) => {
        const texts = JSON.stringify(protoTexts(directory, name));
        return `Promise.resolve(((p) => { const root = new p.Root(); for (const text of ${texts}) p.parse(text, root); return root; })(require('protobufjs')))`;
    });

const pushProtos = {
    name: 'push-protos',
    setup(build) {
        build.onLoad({ filter: RECEIVER_FILE }, args => {
            const source = readFileSync(args.path, 'utf8');
            if (!source.includes('.proto')) return undefined;
            const contents = inlineLoads(source, join(args.path, '..'));
            if (/__dirname\s*,\s*'[\w.-]+\.proto'/.test(contents)) {
                throw new Error(`push-protos: a proto load in ${args.path} has a shape this plugin does not inline`);
            }
            return { contents, loader: 'js' };
        });
    },
};

const cliBuild = (root, options) => ({
    entryPoints: [join(root, 'apps/cli/src/main.ts')],
    bundle: true,
    platform: 'node',
    target: 'node22',
    tsconfig: join(root, 'apps/cli/tsconfig.app.json'),
    plugins: [pushProtos],
    define: { ...fcmDefine(process.env), ...presetDefine(process.env), ...versionDefine(process.env) },
    logLevel: 'warning',
    ...options,
});

module.exports = { FCM_KEYS, PRESET_KEYS, cliBuild, fcmDefine, presetDefine, protoTexts, pushProtos, versionDefine };
