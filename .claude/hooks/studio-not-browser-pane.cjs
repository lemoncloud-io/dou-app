#!/usr/bin/env node
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { readInput, modeOf, decideBlock } = require('./lib.cjs');

const NAME = 'studio-not-browser-pane';
const BROWSER_TOOLS = /^mcp__(Claude_Browser|claude-in-chrome)__(preview_start|navigate|browser_batch)$/;
const BATCH_ACTIONS = new Set(['navigate', 'preview_start']);
const LOCAL_HOST = /^(localhost|\[::1\]|0\.0\.0\.0|127(?:\.\d{1,3}){3}|[\w.-]+\.localhost)$/;
const WEB_DIR = /(?:^|[\s;&'"])((?:\/[^\s;&'"]*)?\/apps\/web|apps\/web)(?=[\s/;&'"]|$)/;
const WEB_COMMAND = /nx\s+(?:run\s+web:serve|serve\s+web)\b|\bweb:start\b|\blocal\b.*--mode[ =]web\b/;
const STUDIO_APPS = ['DoU Studio.app', 'DoU Studio Dev.app'];
const RUN = { encoding: 'utf8', timeout: 2000 };

const installedStudio = (dir = process.env.DOU_STUDIO_APPS_DIR || '/Applications') =>
    STUDIO_APPS.find(app => fs.existsSync(path.join(dir, app))) ?? null;

const commonDir = dir => {
    const result = spawnSync('git', ['-C', dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'], RUN);
    return result.status === 0 ? result.stdout.trim() : null;
};

const configCommand = config =>
    [config?.runtimeExecutable, ...(Array.isArray(config?.runtimeArgs) ? config.runtimeArgs : [])].filter(Boolean).join(' ');

const webDirOf = (text, base) => {
    const found = typeof text === 'string' ? text.match(WEB_DIR)?.[1] : undefined;
    if (!found) return null;
    return path.isAbsolute(found) ? found : base ? path.resolve(base, found) : null;
};

const servesWeb = (text, { base, sameRepo }) => {
    if (typeof text !== 'string') return false;
    const dir = webDirOf(text, base);
    if (dir) return sameRepo(dir);
    return WEB_COMMAND.test(text) && sameRepo(base);
};

const localHosts = () =>
    new Set(
        Object.values(os.networkInterfaces())
            .flat()
            .filter(Boolean)
            .map(entry => (entry.family === 'IPv6' || entry.family === 6 ? `[${entry.address}]` : entry.address))
    );

const localPort = (url, hosts = new Set()) => {
    try {
        const parsed = new URL(/^[a-z]+:\/\//i.test(url) ? url : `http://${url}`);
        if (!/^https?:$/.test(parsed.protocol)) return null;
        if (!LOCAL_HOST.test(parsed.hostname) && !hosts.has(parsed.hostname)) return null;
        return Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80));
    } catch {
        return null;
    }
};

const listenerOf = port => {
    const pids = (spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], RUN).stdout ?? '')
        .trim()
        .split('\n')
        .filter(Boolean)
        .join(',');
    if (!pids) return { command: '', cwd: null };
    const command = spawnSync('ps', ['-o', 'command=', '-p', pids], RUN).stdout ?? '';
    const cwds = (spawnSync('lsof', ['-a', '-p', pids, '-d', 'cwd', '-Fn'], RUN).stdout ?? '')
        .split('\n')
        .filter(line => line.startsWith('n'))
        .map(line => line.slice(1));
    return { command: `${command}\n${cwds.join('\n')}`, cwd: cwds[0] ?? null };
};

const launchConfigs = files => {
    const configs = [];
    for (const file of files) {
        try {
            const list = JSON.parse(fs.readFileSync(file, 'utf8')).configurations;
            if (Array.isArray(list)) configs.push(...list.filter(entry => entry && typeof entry === 'object'));
        } catch {
            continue;
        }
    }
    return configs;
};

const requests = (toolName, toolInput) => {
    if (!BROWSER_TOOLS.test(toolName ?? '')) return [];
    if (!toolName.endsWith('__browser_batch')) return [toolInput];
    const actions = Array.isArray(toolInput?.actions) ? toolInput.actions : [];
    return actions.filter(action => BATCH_ACTIONS.has(action?.name)).map(action => action.input);
};

const targetOf = (request, deps) => {
    if (typeof request?.name === 'string') {
        const config = deps.configs().find(entry => entry.name === request.name);
        return config && servesWeb(configCommand(config), { base: deps.mainCheckout, sameRepo: deps.sameRepo })
            ? `launch config "${request.name}"`
            : null;
    }
    if (typeof request?.url !== 'string') return null;
    const port = localPort(request.url, deps.hosts());
    if (port === null) return null;
    const listener = deps.listener(port);
    return servesWeb(listener.command, { base: listener.cwd, sameRepo: deps.sameRepo }) ? request.url : null;
};

const evaluate = (input, deps) => {
    const found = requests(input?.tool_name, input?.tool_input)
        .map(request => targetOf(request, deps))
        .find(Boolean);
    if (!found) return null;
    const studio = deps.studio();
    if (!studio) return null;
    return {
        target: found,
        reason:
            `${found} is this repo's web app. Open it in the installed ${studio} (start its binary with ` +
            '`--app`), not a browser tab, and do not build Studio for it; make the profile you need in that app. ' +
            'Reproducing, capturing a screen for a design and verifying all count. Follow ' +
            'docs/config/skills/dou-verify/references/runtime-check.md (`--app http://localhost:<port>`, a ' +
            '~/.dou/verify-<topic> profile, `dou-shellctl screenshot`). The software keyboard, safe area and other ' +
            'device-only behaviour go to the simulator (references/device.md). Only if neither can show what you ' +
            'need: ask the person in chat, and once they agree, repeat the same call; the third call in a row passes ' +
            'and is logged as an override.',
    };
};

const defaultDeps = root => {
    const common = commonDir(root);
    const mainCheckout = common ? path.dirname(common) : root;
    const files = [...new Set([path.join(mainCheckout, '.claude', 'launch.json'), path.join(root, '.claude', 'launch.json')])];
    return {
        mainCheckout,
        configs: () => launchConfigs(files),
        listener: listenerOf,
        hosts: localHosts,
        sameRepo: dir => Boolean(common) && fs.existsSync(dir ?? '') && commonDir(dir) === common,
        studio: () => installedStudio(),
    };
};

if (require.main === module) {
    const input = readInput();
    const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
    const verdict = evaluate(input, defaultDeps(root));
    const outcome = decideBlock({
        name: NAME,
        session: input.session_id,
        mode: modeOf(NAME),
        block: Boolean(verdict),
        reason: verdict ? 'repeated after a deny' : undefined,
        detail: verdict ? { tool: input.tool_name, target: verdict.target } : undefined,
    });
    if (outcome.blocked) {
        process.stdout.write(
            `${JSON.stringify({
                hookSpecificOutput: {
                    hookEventName: 'PreToolUse',
                    permissionDecision: 'deny',
                    permissionDecisionReason: verdict.reason,
                },
            })}\n`
        );
    } else if (outcome.observed) {
        process.stdout.write(
            `${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: verdict.reason } })}\n`
        );
    }
}

module.exports = { evaluate, requests, localPort, servesWeb, webDirOf, launchConfigs, installedStudio, defaultDeps };
