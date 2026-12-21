import { createConnection } from 'node:net';
import { join } from 'node:path';

import {
    app,
    BrowserWindow,
    clipboard,
    dialog,
    ipcMain,
    utilityProcess,
    type IpcMainInvokeEvent,
    type MenuItemConstructorOptions,
    type MessageBoxOptions,
} from 'electron';
import { AGENT_CHANNEL, type AgentEngineState } from '@chatic/host-desktop';
import type { ISecureStorage } from '@chatic/storage-safe-storage';

import { IS_DEV_CHANNEL } from '../appChannel';
import { fromTrustedFrame } from '../ipcSenderGate';
import { agentIpcHandler } from './agentIpc';
import { createEngineHost, type EngineProcess } from './engineHost';
import { createEngineSession, type EngineConnectOptions, type EngineSession } from './engineSession';
import { claudeTrayItems, engineEndpoint, engineEndpointFile, engineMcpProgram } from './mcp';
import { trackEngineState } from './engineState';
import { createRuntimeLink, type RuntimeLink } from './runtimeLink';
import { backupVaultOnce, clearingBackup } from './vaultBackup';

export const ENGINE_OFFER_CHANNEL = 'chatic-engine:offer';

export const ENGINE_RUNTIME_CONTRACTS: readonly number[] = [1];

export const engineSessionEnabled = (
    setting: string | undefined,
    platform: NodeJS.Platform,
    devChannel: boolean,
    windowsEngine: string | undefined
): boolean => setting === 'on' && (platform !== 'win32' || devChannel || windowsEngine === 'on');

const ENGINE_READY_TIMEOUT_MS = 20_000;
const CONNECT_TRIES = 20;
const CONNECT_EVERY_MS = 250;

const engineFile = (name: string): string =>
    app.isPackaged ? join(process.resourcesPath, 'engine', name) : join(__dirname, '../engine', name);

const engineProfile = (): string => join(app.getPath('userData'), 'engine');

const connectOnce = (path: string, options: EngineConnectOptions): Promise<RuntimeLink | null> =>
    new Promise(resolve => {
        const endpoint = engineEndpoint(path);
        if (!endpoint) {
            resolve(null);
            return;
        }
        const socket = createConnection(endpoint);
        socket.once('connect', () => resolve(createRuntimeLink(socket, options)));
        socket.once('error', () => {
            socket.destroy();
            resolve(null);
        });
    });

const connectEngine = async (path: string, options: EngineConnectOptions): Promise<RuntimeLink | null> => {
    for (let attempt = 0; attempt < CONNECT_TRIES; attempt += 1) {
        const link = await connectOnce(path, options);
        if (link) return link;
        await new Promise(resolve => setTimeout(resolve, CONNECT_EVERY_MS));
    }
    return null;
};

export interface DesktopEngineOptions {
    vault: Pick<ISecureStorage, 'get' | 'save' | 'clear'>;
    reloadPage: () => void;
}

export type DesktopEngineSession = EngineSession & { agentState(): AgentEngineState };

export const createDesktopEngineSession = ({ vault, reloadPage }: DesktopEngineOptions): DesktopEngineSession => {
    const userData = app.getPath('userData');
    const profile = engineProfile();
    const host = createEngineHost({
        fork: (modulePath, args) =>
            utilityProcess.fork(modulePath, args, {
                serviceName: 'DoU Engine',
                stdio: 'inherit',
            }) as unknown as EngineProcess,
        vault: clearingBackup(vault, userData),
        modulePath: engineFile('engine.mjs'),
        profile,
        stage: IS_DEV_CHANNEL ? 'dev' : 'prod',
        readyTimeoutMs: ENGINE_READY_TIMEOUT_MS,
        mcpProgram: engineMcpProgram(process.execPath, engineFile('main.mjs')),
    });
    const tracker = trackEngineState(host);
    const session = createEngineSession({
        host: tracker.host,
        backup: () => backupVaultOnce(userData),
        connect: options => connectEngine(engineEndpointFile(profile), options),
        reloadPage,
        contracts: ENGINE_RUNTIME_CONTRACTS,
        log: (event, data) => {
            tracker.log(event);
            console.info(`[engine] ${event}`, data ?? '');
        },
    });
    return { ...session, agentState: () => tracker.state(session.decision()) };
};

export const engineClaudeTrayItems = (): MenuItemConstructorOptions[] =>
    claudeTrayItems({
        socketPath: engineEndpointFile(engineProfile()),
        ask: async (message, detail) =>
            (await dialog.showMessageBox({ type: 'question', message, detail, buttons: ['Replace', 'Cancel'] }))
                .response === 0,
        tell: (message, detail) => void dialog.showMessageBox({ type: 'info', message, detail }),
        copy: text => clipboard.writeText(text),
    });

export const pageVault = <V extends Pick<ISecureStorage, 'get' | 'save' | 'clear'>>(vault: V) =>
    clearingBackup(vault, app.getPath('userData'));

export const registerEngineOffer = (engine: EngineSession | undefined): void => {
    const offer = fromTrustedFrame(
        () => null,
        () => engine?.offer() ?? null
    );
    ipcMain.removeAllListeners(ENGINE_OFFER_CHANNEL);
    ipcMain.on(ENGINE_OFFER_CHANNEL, event => {
        event.returnValue = offer(event);
    });
};
export const registerEngineAgent = (engine: DesktopEngineSession | undefined): void => {
    let confirming = false;
    const handler = agentIpcHandler<IpcMainInvokeEvent>({
        socketPath: engine ? engineEndpointFile(engineProfile()) : null,
        state: () => engine?.agentState() ?? { kind: 'absent' },
        copy: text => clipboard.writeText(text),
        confirm: async (event, text) => {
            if (confirming) return false;
            confirming = true;
            const options: MessageBoxOptions = {
                type: 'warning',
                title: text.title,
                message: text.message,
                detail: text.detail,
                buttons: [text.allow, text.cancel],
                defaultId: 1,
                cancelId: 1,
            };
            try {
                const owner = BrowserWindow.fromWebContents(event.sender);
                const { response } = owner
                    ? await dialog.showMessageBox(owner, options)
                    : await dialog.showMessageBox(options);
                return response === 0;
            } catch {
                return false;
            } finally {
                confirming = false;
            }
        },
    });
    ipcMain.removeHandler(AGENT_CHANNEL);
    ipcMain.handle(AGENT_CHANNEL, handler);
};
