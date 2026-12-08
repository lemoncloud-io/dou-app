import { createConnection } from 'node:net';
import { join } from 'node:path';

import { app, clipboard, dialog, ipcMain, utilityProcess, type MenuItemConstructorOptions } from 'electron';
import type { ISecureStorage } from '@chatic/storage-safe-storage';

import { IS_DEV_CHANNEL } from '../appChannel';
import { fromTrustedFrame } from '../ipcSenderGate';
import { createEngineHost, type EngineProcess } from './engineHost';
import { createEngineSession, type EngineConnectOptions, type EngineSession } from './engineSession';
import { claudeTrayItems, engineMcpProgram } from './mcp';
import { createRuntimeLink, type RuntimeLink } from './runtimeLink';
import { backupVaultOnce, clearingBackup } from './vaultBackup';

export const ENGINE_OFFER_CHANNEL = 'chatic-engine:offer';

export const ENGINE_RUNTIME_CONTRACTS: readonly number[] = [1];

export const engineSessionEnabled = (setting: string | undefined, platform: string): boolean =>
    setting === 'on' && platform !== 'win32';

const ENGINE_READY_TIMEOUT_MS = 20_000;
const CONNECT_TRIES = 20;
const CONNECT_EVERY_MS = 250;

const engineFile = (name: string): string =>
    app.isPackaged ? join(process.resourcesPath, 'engine', name) : join(__dirname, '../engine', name);

const engineProfile = (): string => join(app.getPath('userData'), 'engine');

const connectOnce = (path: string, options: EngineConnectOptions): Promise<RuntimeLink | null> =>
    new Promise(resolve => {
        const socket = createConnection(path);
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

export const createDesktopEngineSession = ({ vault, reloadPage }: DesktopEngineOptions): EngineSession => {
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
    return createEngineSession({
        host,
        backup: () => backupVaultOnce(userData),
        connect: options => connectEngine(join(profile, 'mcp.sock'), options),
        reloadPage,
        contracts: ENGINE_RUNTIME_CONTRACTS,
        log: (event, data) => console.info(`[engine] ${event}`, data ?? ''),
    });
};

export const engineClaudeTrayItems = (): MenuItemConstructorOptions[] =>
    claudeTrayItems({
        socketPath: join(engineProfile(), 'mcp.sock'),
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
