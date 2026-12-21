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

    it('requires explicit rollout approval for production Windows only', () => {
        expect(engineSessionEnabled('on', 'win32', false, undefined)).toBe(false);
        expect(engineSessionEnabled('on', 'win32', false, 'off')).toBe(false);
        expect(engineSessionEnabled('on', 'win32', false, 'on')).toBe(true);
        expect(engineSessionEnabled('on', 'win32', true, undefined)).toBe(true);
        expect(engineSessionEnabled('on', 'darwin', false, undefined)).toBe(true);
        expect(engineSessionEnabled('on', 'linux', false, undefined)).toBe(true);
    });

    it('keeps the global switch authoritative during rollout', () => {
        expect(engineSessionEnabled('off', 'win32', false, 'on')).toBe(false);
        expect(engineSessionEnabled(undefined, 'win32', false, 'on')).toBe(false);
        expect(engineSessionEnabled('off', 'darwin', true, undefined)).toBe(false);
    });
});
