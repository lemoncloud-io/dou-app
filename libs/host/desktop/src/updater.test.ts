jest.mock('electron', () => ({
    app: { isPackaged: true, on: jest.fn(), getPath: () => 'logs', getVersion: () => '1.0.0' },
    powerMonitor: { on: jest.fn() },
}));
jest.mock('./updaterLog', () => {
    const log = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
    return { createUpdaterLog: jest.fn(() => log) };
});
jest.mock('electron-updater', () => {
    const listeners: Record<string, (...args: unknown[]) => void> = {};
    return {
        __esModule: true,
        default: {
            autoUpdater: {
                listeners,
                on: jest.fn((event: string, listener: (...args: unknown[]) => void) => (listeners[event] = listener)),
                checkForUpdates: jest.fn(() => Promise.resolve()),
                downloadUpdate: jest.fn(() => Promise.resolve()),
                quitAndInstall: jest.fn(),
            },
        },
    };
});

type Feed = {
    listeners: Record<string, (...args: unknown[]) => void>;
    quitAndInstall: jest.Mock;
    logger?: unknown;
};

const start = (beforeQuit: () => void = jest.fn()) => {
    const host = { pushEvent: jest.fn(), registerHandler: jest.fn() };
    let feed!: Feed;
    let createUpdaterLog!: jest.Mock;
    jest.isolateModules(() => {
        const { startUpdater } = require('./updater');
        feed = require('electron-updater').default.autoUpdater;
        createUpdaterLog = require('./updaterLog').createUpdaterLog;
        startUpdater(host, beforeQuit);
    });
    const handler = (type: string) => host.registerHandler.mock.calls.find(([name]) => name === type)?.[1];
    return {
        host,
        feed,
        createUpdaterLog,
        fire: (event: string, ...args: unknown[]) => feed.listeners[event](...args),
        handler,
    };
};

const pushed = (host: { pushEvent: jest.Mock }) => host.pushEvent.mock.calls.map(([message]) => message);

beforeEach(() => jest.spyOn(global, 'setInterval').mockReturnValue(0 as unknown as NodeJS.Timeout));
afterEach(() => jest.restoreAllMocks());

describe('updater app → web event contract', () => {
    it("pushes 'OnUpdateStatus' through an update's whole course", () => {
        const { host, fire, handler } = start();

        fire('update-available', { version: '2.0.0' });
        handler('StartUpdateDownload')();
        fire('download-progress', { percent: 41.6 });
        fire('update-downloaded', { version: '2.0.0' });

        expect(pushed(host).map(message => (message as { data: unknown }).data)).toEqual([
            { status: 'available', version: '2.0.0' },
            { status: 'downloading', percent: 42 },
            { status: 'downloaded', version: '2.0.0' },
        ]);
    });

    it("pushes 'OnUpdateStatus' error for a download the user started", () => {
        const { host, fire, handler } = start();

        handler('StartUpdateDownload')();
        fire('error', new Error('disk full'));

        expect(pushed(host)).toEqual([
            expect.objectContaining({ type: 'OnUpdateStatus', data: { status: 'error', message: 'disk full' } }),
        ]);
    });

    it('pushes nothing for a failed background check', () => {
        const { host, fire } = start();

        fire('error', new Error('offline'));

        expect(host.pushEvent).not.toHaveBeenCalled();
    });
});

describe('updater restart', () => {
    it('flips the quit guard, then installs with the default arguments', async () => {
        const order: string[] = [];
        const { feed, handler } = start(() => order.push('beforeQuit'));
        feed.quitAndInstall.mockImplementation(() => order.push('quitAndInstall'));
        jest.spyOn(global, 'setImmediate').mockImplementation(((run: () => void) =>
            run()) as unknown as typeof setImmediate);

        handler('RestartToUpdate')();
        for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();

        expect(order).toEqual(['beforeQuit', 'quitAndInstall']);
        expect(feed.quitAndInstall).toHaveBeenCalledWith();
    });
});

describe('updater restart that waits', () => {
    it('installs only after an asynchronous beforeQuit settles', async () => {
        let finish: (() => void) | undefined;
        const { feed, handler } = start(
            () =>
                new Promise<void>(resolve => {
                    finish = resolve;
                })
        );
        jest.spyOn(global, 'setImmediate').mockImplementation(((run: () => void) =>
            run()) as unknown as typeof setImmediate);

        handler('RestartToUpdate')();
        for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();
        expect(feed.quitAndInstall).not.toHaveBeenCalled();

        finish?.();
        for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();
        expect(feed.quitAndInstall).toHaveBeenCalledTimes(1);
    });
});

describe('updater log', () => {
    it('gives the feed the file log, opened with the version and the executable', () => {
        const { feed, createUpdaterLog } = start();
        const log = createUpdaterLog.mock.results[0].value;

        expect(createUpdaterLog).toHaveBeenCalledWith('logs');
        expect(feed.logger).toBe(log);
        expect(log.info).toHaveBeenCalledWith(`Updater started: version 1.0.0, running ${process.execPath}`);
    });
});
