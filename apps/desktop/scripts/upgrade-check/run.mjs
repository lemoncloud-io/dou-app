import { spawn, spawnSync } from 'node:child_process';
import {
    chmodSync,
    copyFileSync,
    cpSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    openSync,
    readFileSync,
    rmSync,
    statSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../..');
const desktop = join(root, 'apps/desktop');
const requireFromRoot = createRequire(join(root, 'package.json'));
const electronBin = requireFromRoot('electron');
const { chromium } = requireFromRoot('playwright-core');
const { build } = requireFromRoot('esbuild');

const SCENARIOS = ['page-relaunch', 'engine-takeover', 'mcp-tools', 'agent-connectors'];
const APP_NAME = 'DoU Dev';
const USER_DATA_NAME = 'chatic-desktop-dev';
const DEPLOYED_DEV_WEB = 'https://dou-dev.chatic.io';
const WEB_ENV_KEYS = /^VITE_[A-Z0-9_]+$/;

const argValue = name => {
    const index = process.argv.indexOf(name);
    return index === -1 ? undefined : process.argv[index + 1];
};

const scenario = argValue('--scenario') ?? 'page-relaunch';
const sabotage = argValue('--sabotage');
const SABOTAGES = ['fresh-home'];
const SOCKET_PATH_LIMIT = 100;
const keep = process.argv.includes('--keep');
const account = { uid: process.env.UPGRADE_CHECK_UID, pwd: process.env.UPGRADE_CHECK_PWD };

const log = line => process.stdout.write(`[upgrade-check] ${line}\n`);
const finish = (passed, reasons = []) => {
    process.stdout.write(passed ? 'upgrade-check: pass\n' : `upgrade-check: fail — ${reasons.join('; ')}\n`);
    process.exit(passed ? 0 : 1);
};

if (!SCENARIOS.includes(scenario)) finish(false, [`unknown scenario ${scenario}; one of ${SCENARIOS.join(', ')}`]);
if (sabotage && !SABOTAGES.includes(sabotage)) {
    finish(false, [`unknown sabotage ${sabotage}; one of ${SABOTAGES.join(', ')}`]);
}
if (!account.uid || !account.pwd) {
    finish(false, ['UPGRADE_CHECK_UID and UPGRADE_CHECK_PWD must name a dev debug-login account']);
}

const wait = ms => new Promise(done => setTimeout(done, ms));

const freePort = () =>
    new Promise((done, fail) => {
        const server = createServer();
        server.listen(0, () => {
            const { port } = server.address();
            server.close(() => done(port));
        });
        server.on('error', fail);
    });

const parseEnvFile = text =>
    Object.fromEntries(
        text
            .split('\n')
            .map(line => line.trim())
            .filter(line => line && !line.startsWith('#') && line.includes('='))
            .map(line => [
                line.slice(0, line.indexOf('=')).trim(),
                line
                    .slice(line.indexOf('=') + 1)
                    .trim()
                    .replace(/^['"]|['"]$/g, ''),
            ])
            .filter(([key]) => WEB_ENV_KEYS.test(key))
    );

const deployedWebEnv = async () => {
    const html = await (await fetch(`${DEPLOYED_DEV_WEB}/`)).text();
    const sources = [...html.matchAll(/src="([^"]+\.js)"/g)].map(match => new URL(match[1], DEPLOYED_DEV_WEB).href);
    let bundle = '';
    for (const source of sources) bundle += await (await fetch(source)).text();
    return Object.fromEntries([...bundle.matchAll(/(VITE_[A-Z0-9_]+):"([^"]*)"/g)].map(match => [match[1], match[2]]));
};

const webEnv = async () =>
    process.env.UPGRADE_CHECK_WEB_ENV
        ? parseEnvFile(readFileSync(process.env.UPGRADE_CHECK_WEB_ENV, 'utf8'))
        : await deployedWebEnv();

const children = new Set();
const track = child => {
    children.add(child);
    child.on('exit', () => children.delete(child));
    return child;
};
const stopAll = () => children.forEach(child => child.kill('SIGKILL'));
process.on('exit', stopAll);

const waitFor = async (probe, timeoutMs, what) => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        if (await probe().catch(() => false)) return;
        if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
        await wait(500);
    }
};

const childEnv = extra =>
    Object.fromEntries(
        Object.entries({ ...process.env, ...extra }).filter(([key]) => !key.startsWith('UPGRADE_CHECK_'))
    );

const startWeb = async env => {
    const port = await freePort();
    const viteBin = join(dirname(requireFromRoot.resolve('vite/package.json')), 'bin', 'vite.js');
    track(
        spawn(
            process.execPath,
            [
                viteBin,
                '--config',
                'apps/desktop-web/vite.config.mts',
                '--mode',
                'dev',
                '--port',
                String(port),
                '--strictPort',
            ],
            {
                cwd: root,
                env: childEnv(env),
                stdio: 'ignore',
            }
        )
    );
    const origin = `http://localhost:${port}`;
    await waitFor(async () => (await fetch(`${origin}/`)).ok, 120_000, 'the desktop-web dev server');
    return origin;
};

const buildShell = (work, name, origin, engineSession, presetFile) => {
    const result = spawnSync('npx', ['electron-vite', 'build', '--mode', 'dev'], {
        cwd: desktop,
        env: childEnv({
            MAIN_VITE_DESKTOP_WEB_URL: origin,
            MAIN_VITE_ENGINE_SESSION: engineSession ? 'on' : 'off',
            DOU_PRESET_DEV_ENV_FILE: presetFile,
        }),
        encoding: 'utf8',
    });
    if (result.status !== 0) throw new Error(`electron-vite build failed for ${name}: ${result.stderr.slice(-800)}`);
    const appDir = join(work, name);
    mkdirSync(appDir, { recursive: true });
    cpSync(join(desktop, 'out'), join(appDir, 'out'), { recursive: true });
    cpSync(join(desktop, 'package.json'), join(appDir, 'package.json'));
    if (existsSync(join(desktop, 'resources'))) {
        cpSync(join(desktop, 'resources'), join(appDir, 'resources'), { recursive: true });
    }
    symlinkSync(join(root, 'node_modules'), join(appDir, 'node_modules'));
    return appDir;
};

const launch = async (appDir, home, inspectPort = null, extraEnv = {}) => {
    const port = await freePort();
    const child = track(
        spawn(
            electronBin,
            [appDir, `--remote-debugging-port=${port}`, ...(inspectPort ? [`--inspect=${inspectPort}`] : [])],
            {
                env: childEnv({ CFFIXED_USER_HOME: home, ...extraEnv }),
                stdio: ['ignore', ...Array(2).fill(openSync(`${home}-shell.log`, 'a'))],
            }
        )
    );
    const isolated = join(home, 'Library', 'Application Support', USER_DATA_NAME);
    try {
        await waitFor(async () => existsSync(isolated), 20_000, `the shell to use the isolated userData ${isolated}`);
    } catch (error) {
        child.kill('SIGKILL');
        throw error;
    }
    await waitFor(
        async () => (await fetch(`http://127.0.0.1:${port}/json/version`)).ok,
        60_000,
        'the shell debug port'
    );
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    return { child, browser };
};

const mainPage = async (browser, origin) => {
    let page;
    await waitFor(
        async () => {
            page = browser
                .contexts()
                .flatMap(context => context.pages())
                .find(candidate => candidate.url().startsWith(origin));
            return Boolean(page);
        },
        60_000,
        'the shell window to load the web'
    );
    await page.waitForLoadState('domcontentloaded');
    return page;
};

const shellOrTour = async page => {
    const shell = page.getByRole('navigation', { name: 'Navigation' });
    const tour = page.getByRole('dialog').filter({ hasText: 'Welcome to DoU' });
    await shell.or(tour).first().waitFor({ state: 'visible', timeout: 45_000 });
    if (await tour.isVisible()) await tour.getByRole('button', { name: 'Close' }).click();
    await shell.waitFor({ state: 'visible', timeout: 15_000 });
};

const signedIn = async page => {
    try {
        await shellOrTour(page);
        return !new URL(page.url()).pathname.startsWith('/auth');
    } catch {
        return false;
    }
};

const signIn = async (page, origin, persona) => {
    if (persona === 'guest') {
        await page.goto(`${origin}/auth/welcome`);
        await page.getByRole('button', { name: 'Start chatting' }).click();
        await shellOrTour(page);
        return;
    }
    await page.goto(`${origin}/auth/debug`);
    await page.locator('#debug-email').fill(account.uid);
    await page.locator('#debug-password').fill(account.pwd);
    await page.locator('form button[type=submit]').click();
    await shellOrTour(page);
    await wait(5_000);
};

const pageSnapshot = page =>
    page.evaluate(() => {
        const read = key => window.localStorage.getItem(key);
        const offer = window.CHATIC_APP_RUNTIME;
        return {
            path: window.location.pathname,
            deviceId: read('chatic-device-id'),
            selectedCloudId: read('chatic-selected-cloud-id'),
            selectedPlaceId: read('chatic-selected-place-id'),
            joinedClouds: read('chatic-joined-clouds'),
            runtimeOffer:
                offer && typeof offer === 'object'
                    ? { sessionOwner: offer.sessionOwner ?? null, held: offer.held === true }
                    : null,
        };
    });

const quit = async ({ child, browser }) => {
    await browser.close().catch(() => undefined);
    if (child.exitCode !== null) return;
    child.kill('SIGTERM');
    const exited = await Promise.race([
        new Promise(done => child.once('exit', () => done(true))),
        wait(15_000).then(() => false),
    ]);
    if (!exited) child.kill('SIGKILL');
};

const probeVault = async (work, userData) => {
    const outfile = join(work, 'probe', 'vaultProbe.cjs');
    if (!existsSync(outfile)) {
        await build({
            entryPoints: [join(here, 'vaultProbe.ts')],
            bundle: true,
            platform: 'node',
            format: 'cjs',
            target: 'node20',
            external: ['electron'],
            tsconfig: join(desktop, 'tsconfig.json'),
            outfile,
            logLevel: 'warning',
        });
    }
    const result = spawnSync(electronBin, [outfile], {
        env: childEnv({ PROBE_USERDATA: userData, PROBE_APP_NAME: APP_NAME }),
        encoding: 'utf8',
        timeout: 60_000,
    });
    const line = (result.stdout ?? '').split('\n').find(entry => entry.startsWith('PROBE '));
    if (!line) throw new Error(`the vault probe printed nothing (exit ${result.status})`);
    return JSON.parse(line.slice('PROBE '.length));
};

const realUserData = join(homedir(), 'Library', 'Application Support', USER_DATA_NAME);
const fingerprint = path => (existsSync(path) ? `${statSync(path).size}:${statSync(path).mtimeMs}` : 'absent');

const listTools = socketPath =>
    new Promise((done, fail) => {
        const socket = createConnection(socketPath);
        let buffer = '';
        const send = message => socket.write(`${JSON.stringify(message)}\n`);
        const timer = setTimeout(() => {
            socket.destroy();
            fail(new Error('the MCP socket did not answer tools/list'));
        }, 20_000);
        socket.on('connect', () => {
            send({
                jsonrpc: '2.0',
                id: 1,
                method: 'initialize',
                params: {
                    protocolVersion: '2025-06-18',
                    capabilities: {},
                    clientInfo: { name: 'upgrade-check', version: '0' },
                },
            });
            send({ jsonrpc: '2.0', method: 'notifications/initialized' });
            send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
        });
        socket.on('data', chunk => {
            buffer += chunk.toString('utf8');
            for (const line of buffer.split('\n').slice(0, -1)) {
                let message;
                try {
                    message = JSON.parse(line);
                } catch {
                    clearTimeout(timer);
                    socket.destroy();
                    fail(new Error('the MCP socket answered a line that is not JSON'));
                    return;
                }
                if (message.id === 2) {
                    clearTimeout(timer);
                    socket.end();
                    done(message.result?.tools ?? []);
                }
            }
            buffer = buffer.slice(buffer.lastIndexOf('\n') + 1);
        });
        socket.on('error', error => {
            clearTimeout(timer);
            fail(error);
        });
    });

const closeWindowsInMain = async inspectPort => {
    const [target] = await (await fetch(`http://127.0.0.1:${inspectPort}/json/list`)).json();
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((done, fail) => {
        socket.onopen = done;
        socket.onerror = () => fail(new Error('the main process inspector did not open'));
    });
    const answered = new Promise(done => {
        socket.onmessage = event => {
            const message = JSON.parse(String(event.data));
            if (message.id === 1) {
                done(
                    message.result?.exceptionDetails
                        ? JSON.stringify(
                              message.result.exceptionDetails.exception?.description ??
                                  message.result.exceptionDetails.text
                          )
                        : message.result?.result?.value
                );
            }
        };
    });
    socket.send(
        JSON.stringify({
            id: 1,
            method: 'Runtime.evaluate',
            params: {
                expression:
                    "(() => { const { BrowserWindow } = require('electron'); BrowserWindow.getAllWindows().forEach(win => win.close()); return BrowserWindow.getAllWindows().filter(win => win.isVisible()).length; })()",
                returnByValue: true,
                includeCommandLineAPI: true,
            },
        })
    );
    const visible = await answered;
    socket.close();
    if (visible !== 0) throw new Error(`closing the windows left ${visible} visible`);
};

const engineCall = (socketPath, method, params = {}) =>
    new Promise((done, fail) => {
        const socket = createConnection(socketPath);
        let buffer = '';
        const timer = setTimeout(() => {
            socket.destroy();
            fail(new Error(`the engine did not answer ${method}`));
        }, 20_000);
        socket.on('connect', () => socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })}\n`));
        socket.on('data', chunk => {
            buffer += chunk.toString('utf8');
            for (const line of buffer.split('\n').slice(0, -1)) {
                const message = JSON.parse(line);
                if (message.id !== 1) continue;
                clearTimeout(timer);
                socket.end();
                if (message.error) fail(new Error(`${method} failed: ${JSON.stringify(message.error)}`));
                else done(message.result);
            }
            buffer = buffer.slice(buffer.lastIndexOf('\n') + 1);
        });
        socket.on('error', error => {
            clearTimeout(timer);
            fail(error);
        });
    });

const registeredArgv = async socketPath => {
    const result = await engineCall(socketPath, 'dou/register/list');
    if (!Array.isArray(result?.argv)) throw new Error(`dou/register/list answered no argv: ${JSON.stringify(result)}`);
    return result.argv;
};

const claudeHome = home => {
    const bin = join(home, 'stub-bin');
    mkdirSync(bin, { recursive: true });
    for (const name of ['claude', 'codex']) {
        copyFileSync(join(here, `stub-${name}.cjs`), join(bin, name));
        chmodSync(join(bin, name), 0o755);
    }
    mkdirSync(join(home, 'Library', 'Application Support', 'Claude'), { recursive: true });
    const keychains = join(home, 'Library', 'Keychains');
    if (!existsSync(keychains)) symlinkSync(join(homedir(), 'Library', 'Keychains'), keychains);
    return { HOME: home, PATH: `${bin}:${process.env.PATH ?? ''}` };
};

const realClaudeFiles = [
    join(homedir(), '.claude.json'),
    join(homedir(), '.claude', 'settings.json'),
    join(homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'),
    join(homedir(), '.codex', 'config.toml'),
];

const realClaudeMarks = work =>
    realClaudeFiles.map(path => {
        if (!existsSync(path)) return `${path}: absent`;
        const text = readFileSync(path, 'utf8');
        const stable = path.endsWith('.claude.json') || path.endsWith('config.toml') ? '' : ` ${fingerprint(path)}`;
        return `${path}: ${text.includes(work) ? 'names the check' : 'clean'}${stable}`;
    });

const readJson = path => {
    try {
        return JSON.parse(readFileSync(path, 'utf8'));
    } catch {
        return null;
    }
};

const engineServer = config =>
    Object.values(config?.mcpServers ?? {}).find(server =>
        (server?.args ?? []).some(arg => String(arg).endsWith('/engine/main.mjs'))
    );

const openClaudePage = async page => {
    await page.evaluate(() => {
        window.history.pushState({}, '', '/settings');
        window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await page.getByRole('button', { name: /^Claude\b/ }).click({ timeout: 30_000 });
    await page.getByRole('heading', { name: 'Claude Code' }).waitFor({ state: 'visible', timeout: 30_000 });
};

const connectClient = async (page, client) => {
    const card = page.getByRole('region', { name: client });
    await card.getByRole('button', { name: 'Connect', exact: true }).click({ timeout: 30_000 });
    await card.getByText('Connected', { exact: true }).waitFor({ state: 'visible', timeout: 30_000 });
};

const checkConnectors = async (page, home, socketPath) => {
    const reasons = [];
    await openClaudePage(page);
    await connectClient(page, 'Claude Code');
    const code = engineServer(readJson(join(home, '.claude.json')));
    if (!code) reasons.push('Connect left no engine server in the temporary .claude.json');
    await connectClient(page, 'Claude Desktop');
    const desktop = engineServer(
        readJson(join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'))
    );
    if (!desktop) reasons.push('Connect left no engine server in the temporary Claude Desktop config');
    await connectClient(page, 'Codex');
    const codexConfigPath = join(home, '.codex', 'config.toml');
    const codexConfig = existsSync(codexConfigPath) ? readFileSync(codexConfigPath, 'utf8') : '';
    if (!codexConfig.includes('/engine/main.mjs')) {
        reasons.push('Connect left no engine server in the temporary ~/.codex/config.toml');
    }
    const listed = await engineCall(socketPath, 'dou/register/list');
    log(
        `engine registrations: code ${listed.claudeCode}, desktop ${listed.claudeDesktop}, codex ${listed.codex}, name ${listed.name}`
    );
    if (listed.codex !== 'registered') reasons.push(`the engine reports Codex ${listed.codex}`);
    if (listed.claudeCode !== 'registered') reasons.push(`the engine reports Claude Code ${listed.claudeCode}`);
    if (listed.claudeDesktop !== 'registered') {
        reasons.push(`the engine reports Claude Desktop ${listed.claudeDesktop}`);
    }
    await page.getByRole('tab', { name: 'Permissions' }).click({ timeout: 30_000 });
    await page.getByRole('radio', { name: /^Read only/ }).check({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Saved.', { exact: true }).waitFor({ state: 'visible', timeout: 30_000 });
    const saved = await engineCall(socketPath, 'dou/settings/get');
    log(`engine access after "Read only": ${saved?.settings?.tier}`);
    if (saved?.settings?.tier !== 'read') {
        reasons.push(`the engine settings say tier ${saved?.settings?.tier} after saving "Read only"`);
    }
    await page.getByRole('tab', { name: 'Activity' }).click({ timeout: 30_000 });
    await page
        .getByText('Cleared when DoU restarts. Message text is not kept.')
        .waitFor({ state: 'visible', timeout: 30_000 });
    const calls = existsSync(join(home, 'claude-calls.log'))
        ? readFileSync(join(home, 'claude-calls.log'), 'utf8')
        : '';
    if (!calls.includes('"add"')) reasons.push('the engine never ran the stub claude, so it may have used a real one');
    const codexCalls = join(home, 'codex-calls.log');
    if (!(existsSync(codexCalls) && readFileSync(codexCalls, 'utf8').includes('"add"'))) {
        reasons.push('the engine never ran the stub codex, so it may have used a real one');
    }
    return reasons;
};

const listToolsThroughPipe = argv =>
    new Promise((done, fail) => {
        const [command, ...args] = argv;
        const child = spawn(command, args, {
            env: childEnv({}),
            stdio: ['pipe', 'pipe', 'pipe'],
        });
        let buffer = '';
        let errors = '';
        const timer = setTimeout(() => {
            child.kill();
            fail(new Error(`the Claude pipe did not answer tools/list: ${errors.trim()}`));
        }, 30_000);
        const send = message => child.stdin.write(`${JSON.stringify(message)}\n`);
        child.stderr.on('data', chunk => {
            errors += chunk.toString('utf8');
        });
        child.stdout.on('data', chunk => {
            buffer += chunk.toString('utf8');
            for (const line of buffer.split('\n').slice(0, -1)) {
                const message = JSON.parse(line);
                if (message.id === 2) {
                    clearTimeout(timer);
                    child.stdin.end();
                    done(message.result?.tools ?? []);
                }
            }
            buffer = buffer.slice(buffer.lastIndexOf('\n') + 1);
        });
        send({
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: {
                protocolVersion: '2025-06-18',
                capabilities: {},
                clientInfo: { name: 'upgrade-check', version: '0' },
            },
        });
        send({ jsonrpc: '2.0', method: 'notifications/initialized' });
        send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    });

const compare = (reasons, label, before, after) => {
    if (JSON.stringify(before) !== JSON.stringify(after)) {
        reasons.push(`${label} changed: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
    }
};

const runPersona = async (work, persona, origin, oldApp, newApp, engineScenario) => {
    const reasons = [];
    const home = join(work, `home-${persona}`);
    mkdirSync(home, { recursive: true });
    const userData = join(home, 'Library', 'Application Support', USER_DATA_NAME);
    try {
        const first = await launch(oldApp, home);
        const firstPage = await mainPage(first.browser, origin);
        await signIn(firstPage, origin, persona);
        const before = await pageSnapshot(firstPage);
        await quit(first);
        if (!existsSync(join(userData, 'secrets.bin'))) reasons.push(`no vault at the isolated userData ${userData}`);
        const vaultBefore = await probeVault(work, userData);
        log(
            `${persona} before: user ${vaultBefore.userId}, clouds ${vaultBefore.clouds.length}, device ${before.deviceId ?? 'none'}`
        );
        if (!vaultBefore.userId) reasons.push('the first launch left no signed-in session in the vault');
        if (persona === 'guest' && !before.deviceId) {
            reasons.push('the guest launch left no device id, so the check would prove nothing');
        }
        if (persona === 'account' && vaultBefore.clouds.length === 0) {
            reasons.push('the account launch cached no cloud, so the check would prove nothing');
        }

        const secondHome = sabotage === 'fresh-home' ? join(work, `home-${persona}-fresh`) : home;
        mkdirSync(secondHome, { recursive: true });
        const inspectPort = scenario === 'mcp-tools' ? await freePort() : null;
        const second = await launch(
            newApp,
            secondHome,
            inspectPort,
            scenario === 'agent-connectors' ? claudeHome(secondHome) : {}
        );
        const secondPage = await mainPage(second.browser, origin);
        const consoleLines = [];
        secondPage.on('console', message => {
            if (message.type() === 'error' || message.type() === 'warning') {
                consoleLines.push(`${message.type()}: ${message.text()}`);
            }
        });
        const stillSignedIn = await signedIn(secondPage);
        const keepEvidence = async label => {
            if (!keep) return;
            await secondPage.screenshot({ path: join(work, `${persona}-${label}.png`) }).catch(() => undefined);
            writeFileSync(join(work, `${persona}-${label}.console.txt`), consoleLines.join('\n'));
        };
        if (!stillSignedIn) await keepEvidence('relaunch');
        let after = await pageSnapshot(secondPage);
        if (engineScenario) {
            await secondPage.reload();
            if (!(await signedIn(secondPage))) {
                await keepEvidence('reload');
                reasons.push(`a reload is not signed in (path ${new URL(secondPage.url()).pathname})`);
            }
            after = await pageSnapshot(secondPage);
        }
        if (scenario === 'agent-connectors') {
            const socketPath = join(secondHome, 'Library', 'Application Support', USER_DATA_NAME, 'engine', 'mcp.sock');
            reasons.push(...(await checkConnectors(secondPage, secondHome, socketPath)));
            await keepEvidence('agent');
            after = await pageSnapshot(secondPage);
        }
        if (scenario === 'mcp-tools') {
            const socketPath = join(userData, 'engine', 'mcp.sock');
            if (Buffer.byteLength(socketPath) > SOCKET_PATH_LIMIT) {
                reasons.push(`the MCP socket path is ${Buffer.byteLength(socketPath)} bytes, over the unix limit`);
            } else if (!existsSync(socketPath)) reasons.push(`no MCP socket at ${socketPath}`);
            else {
                const tools = await listTools(socketPath).catch(error => {
                    reasons.push(String(error.message ?? error));
                    return [];
                });
                log(`MCP tools: ${tools.length}`);
                if (tools.length === 0) reasons.push('the MCP socket listed no tools');
                const argv = await registeredArgv(socketPath).catch(error => {
                    reasons.push(String(error.message ?? error));
                    return [];
                });
                log(
                    `registered Claude command: ${argv.map(part => (part.includes(work) ? part.replace(work, '<work>') : part)).join(' ')}`
                );
                const expected = ['/usr/bin/env', 'ELECTRON_RUN_AS_NODE=1'];
                if (
                    argv[0] !== expected[0] ||
                    argv[1] !== expected[1] ||
                    !String(argv[3] ?? '').endsWith('/engine/main.mjs')
                ) {
                    reasons.push(
                        `the engine registers ${JSON.stringify(argv[0])} … instead of the app binary run as Node with engine/main.mjs`
                    );
                }
                const pipedOpen = await listToolsThroughPipe(argv).catch(error => {
                    reasons.push(String(error.message ?? error));
                    return [];
                });
                log(`MCP tools through the Claude pipe: ${pipedOpen.length}`);
                await closeWindowsInMain(inspectPort).catch(error => reasons.push(String(error.message ?? error)));
                await wait(2_000);
                log(`after closing the window: shell exit ${second.child.exitCode}, socket ${existsSync(socketPath)}`);
                const piped = await listToolsThroughPipe(argv).catch(error => {
                    reasons.push(String(error.message ?? error));
                    return [];
                });
                log(`MCP tools through the Claude pipe with the window closed: ${piped.length}`);
                if (piped.length === 0) reasons.push('the Claude pipe listed no tools with the window closed');
            }
        }
        await quit(second);
        const vaultAfter = await probeVault(work, join(secondHome, 'Library', 'Application Support', USER_DATA_NAME));
        log(
            `${persona} after: user ${vaultAfter.userId}, clouds ${vaultAfter.clouds.length}, device ${after.deviceId ?? 'none'}, offer ${JSON.stringify(after.runtimeOffer)}`
        );

        if (!stillSignedIn) reasons.push(`the relaunch is not signed in (path ${after.path})`);
        compare(
            reasons,
            'vault user',
            [vaultBefore.userId, vaultBefore.accountId],
            [vaultAfter.userId, vaultAfter.accountId]
        );
        compare(reasons, 'vault clouds', vaultBefore.clouds, vaultAfter.clouds);
        compare(reasons, 'device id', before.deviceId, after.deviceId);
        compare(
            reasons,
            'selected cloud',
            [before.selectedCloudId, before.selectedPlaceId],
            [after.selectedCloudId, after.selectedPlaceId]
        );
        compare(reasons, 'joined clouds', before.joinedClouds, after.joinedClouds);
        if (engineScenario && !(after.runtimeOffer?.sessionOwner === 'native' && after.runtimeOffer.held)) {
            reasons.push('the shell did not hand the session to the engine');
        }
    } catch (error) {
        reasons.push(String(error?.message ?? error));
    }
    return reasons.map(reason => `${persona}: ${reason}`);
};

const run = async () => {
    const work = mkdtempSync('/tmp/uc-');
    const realBefore = fingerprint(join(realUserData, 'secrets.bin'));
    const claudeBefore = realClaudeMarks(work);
    const reasons = [];
    try {
        const env = await webEnv();
        log(`web env keys: ${Object.keys(env).length}`);
        const origin = await startWeb(env);
        log(`desktop-web at ${origin}`);
        const presetFile = join(work, 'dev-preset.env');
        writeFileSync(
            presetFile,
            Object.entries(env)
                .map(([key, value]) => `${key}=${value}\n`)
                .join('')
        );
        const engineScenario = scenario !== 'page-relaunch';
        const oldApp = buildShell(work, 'old', origin, false, presetFile);
        const newApp = engineScenario ? buildShell(work, 'new', origin, true, presetFile) : oldApp;
        for (const persona of scenario === 'agent-connectors' ? ['guest'] : ['guest', 'account']) {
            reasons.push(...(await runPersona(work, persona, origin, oldApp, newApp, engineScenario)));
        }
    } catch (error) {
        reasons.push(String(error?.message ?? error));
    } finally {
        stopAll();
        if (fingerprint(join(realUserData, 'secrets.bin')) !== realBefore) {
            reasons.push(`the real userData at ${realUserData} changed`);
        }
        compare(reasons, 'the real Claude files', claudeBefore, realClaudeMarks(work));
        if (keep) log(`kept ${work}`);
        else rmSync(work, { recursive: true, force: true });
    }
    writeFileSync(join(tmpdir(), 'upgrade-check-last.json'), JSON.stringify({ scenario, reasons }, null, 2));
    finish(reasons.length === 0, reasons);
};

void run();
