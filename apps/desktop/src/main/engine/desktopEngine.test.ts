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

    it('runs the engine on every platform and channel only when explicitly enabled', () => {
        expect(engineSessionEnabled('on')).toBe(true);
        expect(engineSessionEnabled('off')).toBe(false);
        expect(engineSessionEnabled(undefined)).toBe(false);
    });
});
