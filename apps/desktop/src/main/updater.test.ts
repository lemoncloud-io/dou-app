import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { pushedEventErrors, pushedEvents } from './appEventContract';
import { startUpdater } from './updater';

jest.mock('electron', () => ({
    app: {
        isPackaged: true,
        on: jest.fn(),
        getPath: () => mockLogs,
        getVersion: () => '1.0.0',
    },
    powerMonitor: { on: jest.fn() },
}));
jest.mock('electron-updater', () => ({
    __esModule: true,
    default: {
        autoUpdater: { on: jest.fn(), checkForUpdates: async () => undefined, downloadUpdate: async () => undefined },
    },
}));

const mockLogs = mkdtempSync(join(tmpdir(), 'updater-'));
const fire = (event: string, ...args: unknown[]): void => {
    const calls: [string, (...rest: unknown[]) => void][] =
        require('electron-updater').default.autoUpdater.on.mock.calls;
    calls.find(([name]) => name === event)?.[1](...args);
};

describe('updater app → web event contract', () => {
    const host = { pushEvent: jest.fn(), registerHandler: jest.fn() };
    const handler = (type: string) => host.registerHandler.mock.calls.find(([name]) => name === type)?.[1];

    beforeAll(() => {
        jest.spyOn(global, 'setInterval').mockReturnValue(0 as unknown as NodeJS.Timeout);
        startUpdater(host as never, jest.fn());
    });
    beforeEach(() => host.pushEvent.mockClear());
    afterAll(() => {
        jest.restoreAllMocks();
        rmSync(mockLogs, { recursive: true, force: true });
    });

    it("pushes 'OnUpdateStatus' in the vocabulary's shape through an update's whole course", () => {
        fire('update-available', { version: '2.0.0' });
        handler('StartUpdateDownload')();
        fire('download-progress', { percent: 41.6 });
        fire('update-downloaded', { version: '2.0.0' });

        expect(pushedEvents(host.pushEvent)).toHaveLength(3);
        expect(pushedEventErrors(pushedEvents(host.pushEvent))).toEqual([]);
    });

    it("pushes 'OnUpdateStatus' error in the vocabulary's shape", () => {
        handler('StartUpdateDownload')();
        fire('error', new Error('disk full'));

        expect(pushedEvents(host.pushEvent)).toHaveLength(1);
        expect(pushedEventErrors(pushedEvents(host.pushEvent))).toEqual([]);
    });
});
