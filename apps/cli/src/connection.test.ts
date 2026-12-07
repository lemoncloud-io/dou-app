import type { RuntimeEngine } from '@chatic/runtime/engine';

import { NODE_RELAY_GUARD_POLICY, deviceTokenBox, startConnection, startPushRegistration } from './connection';

const fake = (ready: boolean) => {
    const stopBackground = jest.fn();
    const stopSockets = jest.fn();
    const stopReady = jest.fn();
    let onReady: () => void = () => undefined;
    const state = { ready };
    const connection = { startBackground: jest.fn(() => stopBackground), startSockets: jest.fn(() => stopSockets) };
    const session = {
        initialize: jest.fn(async () => undefined),
        isReady: () => state.ready,
        subscribeReady: jest.fn((listener: () => void) => {
            onReady = listener;
            return stopReady;
        }),
    };
    const stopRelayGuard = jest.fn();
    const stopCloudGuard = jest.fn();
    const relayCredentialGuard = jest.fn(() => ({ start: () => stopRelayGuard }));
    const cloudCredentialGuard = jest.fn(() => ({ start: () => stopCloudGuard }));
    const engine = {
        sessionController: () => session,
        connectionController: () => connection,
        relayCredentialGuard,
        cloudCredentialGuard,
    } as unknown as RuntimeEngine;
    return {
        engine,
        connection,
        session,
        state,
        stopBackground,
        stopSockets,
        stopReady,
        relayCredentialGuard,
        cloudCredentialGuard,
        stopRelayGuard,
        stopCloudGuard,
        fire: () => onReady(),
    };
};

describe('startConnection', () => {
    it('starts the sockets at once when the session is ready, and stops everything once', () => {
        const f = fake(true);
        const stop = startConnection(f.engine, () => 'd1');
        expect(f.session.initialize).toHaveBeenCalledTimes(1);
        expect(f.connection.startBackground).toHaveBeenCalledTimes(1);
        expect(f.connection.startSockets).toHaveBeenCalledTimes(1);
        stop();
        stop();
        expect(f.stopSockets).toHaveBeenCalledTimes(1);
        expect(f.stopBackground).toHaveBeenCalledTimes(1);
        expect(f.stopReady).toHaveBeenCalledTimes(1);
    });

    it('waits for the session and starts the sockets only once', () => {
        const f = fake(false);
        startConnection(f.engine, () => 'd1');
        expect(f.connection.startSockets).not.toHaveBeenCalled();
        f.state.ready = true;
        f.fire();
        f.fire();
        expect(f.connection.startSockets).toHaveBeenCalledTimes(1);
    });

    it('starts the relay and cloud credential guards and stops them with the rest', () => {
        const f = fake(true);
        const stop = startConnection(f.engine, () => 'd1');
        expect(f.relayCredentialGuard).toHaveBeenCalledWith(NODE_RELAY_GUARD_POLICY);
        expect(f.cloudCredentialGuard).toHaveBeenCalledTimes(1);
        stop();
        expect(f.stopRelayGuard).toHaveBeenCalledTimes(1);
        expect(f.stopCloudGuard).toHaveBeenCalledTimes(1);
    });
});

describe('the device token box', () => {
    it('hands out the latest token and tells the registration when it changes', async () => {
        const box = deviceTokenBox();
        const delegate = box.delegate();
        const changed = jest.fn();
        delegate.subscribeTokenChange?.(changed);
        expect(await delegate.fetchDeviceToken()).toBeNull();
        box.set('t1');
        box.set('t1');
        expect(await delegate.fetchDeviceToken()).toBe('t1');
        expect(changed).toHaveBeenCalledTimes(1);
        expect(delegate).toMatchObject({ platform: 'desktop', application: 'chatic' });
    });

    it('starts the engine push registration with the box and the session device id', () => {
        const stopRegistration = jest.fn();
        const pushRegistration = jest.fn(() => ({ start: () => stopRegistration }));
        const engine = { pushRegistration } as unknown as RuntimeEngine;
        const box = deviceTokenBox();
        const stop = startPushRegistration(engine, box, () => 'd1');
        const [{ delegate, deviceIds }] = pushRegistration.mock.calls[0] as unknown as [
            { delegate: () => unknown; deviceIds: () => unknown },
        ];
        expect(delegate()).toBe(box.delegate());
        expect(deviceIds()).toEqual({ deviceId: 'd1' });
        stop();
        expect(stopRegistration).toHaveBeenCalledTimes(1);
    });
});
