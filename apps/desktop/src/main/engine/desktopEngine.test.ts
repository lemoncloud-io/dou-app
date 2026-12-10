jest.mock('electron', () => ({
    app: { isPackaged: false, getPath: () => '/data/userData' },
    ipcMain: { on: jest.fn(), removeAllListeners: jest.fn() },
    utilityProcess: { fork: jest.fn() },
}));

import { RUNTIME_CONTRACTS } from '@chatic/runtime/remote';

import { ENGINE_RUNTIME_CONTRACTS, engineSessionEnabled } from './desktopEngine';

describe('desktop engine switches', () => {
    it('offers the contracts the bundled engine speaks', () => {
        expect(ENGINE_RUNTIME_CONTRACTS).toEqual(RUNTIME_CONTRACTS);
    });

    it('runs the engine only when the build turns it on, and never on Windows', () => {
        expect(engineSessionEnabled('on', 'darwin')).toBe(true);
        expect(engineSessionEnabled('on', 'linux')).toBe(true);
        expect(engineSessionEnabled('on', 'win32')).toBe(false);
        expect(engineSessionEnabled('off', 'darwin')).toBe(false);
        expect(engineSessionEnabled(undefined, 'darwin')).toBe(false);
    });
});
