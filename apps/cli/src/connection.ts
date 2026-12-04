import { readSessionDeviceId } from '@chatic/runtime/api';
import type { DeviceTokenDelegate, PushDeviceIds, RuntimeEngine, SessionStalenessPolicy } from '@chatic/runtime/engine';

export const NODE_RELAY_GUARD_POLICY: SessionStalenessPolicy = {
    checkOnRelayVerified: true,
    forceRefresh: true,
};

export const startConnection = (engine: RuntimeEngine, deviceId: () => string = readSessionDeviceId): (() => void) => {
    const stops: (() => void)[] = [];
    const session = engine.sessionController({ deviceId });
    const connection = engine.connectionController({ deviceId });
    void session.initialize();
    stops.push(connection.startBackground());
    let socketsStarted = false;
    const startSockets = (): void => {
        if (socketsStarted || !session.isReady()) return;
        socketsStarted = true;
        stops.push(connection.startSockets());
    };
    stops.push(session.subscribeReady(startSockets));
    startSockets();
    stops.push(engine.relayCredentialGuard(NODE_RELAY_GUARD_POLICY).start(), engine.cloudCredentialGuard().start());
    return () => {
        stops.reverse().forEach(stop => stop());
        stops.length = 0;
    };
};

export interface DeviceTokenBox {
    set(token: string | null): void;
    delegate(): DeviceTokenDelegate;
}

export const DESKTOP_PUSH_PLATFORM = 'desktop';

export const deviceTokenBox = (platform: string = DESKTOP_PUSH_PLATFORM): DeviceTokenBox => {
    let token: string | null = null;
    const listeners = new Set<() => void>();
    const delegate: DeviceTokenDelegate = {
        fetchDeviceToken: async () => token,
        platform,
        application: 'chatic',
        subscribeTokenChange: onChange => {
            listeners.add(onChange);
            return () => {
                listeners.delete(onChange);
            };
        },
    };
    return {
        set: next => {
            if (token === next) return;
            token = next;
            listeners.forEach(listener => listener());
        },
        delegate: () => delegate,
    };
};

export const startPushRegistration = (
    engine: RuntimeEngine,
    box: DeviceTokenBox,
    deviceId: () => string = readSessionDeviceId
): (() => void) =>
    engine
        .pushRegistration({
            delegate: () => box.delegate(),
            deviceIds: (): PushDeviceIds => ({ deviceId: deviceId() }),
        })
        .start();
