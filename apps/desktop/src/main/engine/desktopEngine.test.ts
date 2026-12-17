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

    it('runs the engine only when the build turns it on, and on Windows only in the dev app', () => {
        expect(engineSessionEnabled('on', 'darwin', false)).toBe(true);
        expect(engineSessionEnabled('on', 'linux', false)).toBe(true);
        expect(engineSessionEnabled('on', 'win32', false)).toBe(false);
        expect(engineSessionEnabled('on', 'win32', true)).toBe(true);
        expect(engineSessionEnabled('off', 'darwin', true)).toBe(false);
        expect(engineSessionEnabled(undefined, 'win32', true)).toBe(false);
    });
});
