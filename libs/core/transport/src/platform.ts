import type { TransportPlatformPorts } from '@chatic/ports';

export type { DeviceEnvironment, OnlineSignal, TransportPlatformPorts } from '@chatic/ports';

export interface ITransportPlatform {
    configure(ports: TransportPlatformPorts): void;
    ports(): TransportPlatformPorts;
}

class TransportPlatform implements ITransportPlatform {
    private configured: TransportPlatformPorts | null = null;

    configure(ports: TransportPlatformPorts): void {
        this.configured = ports;
    }

    ports(): TransportPlatformPorts {
        if (!this.configured) {
            throw new Error(
                '[transport] the platform ports were used before any were configured — the entry point has to ' +
                    'pass `transport` to createRuntime() before a socket is opened or the link is read.'
            );
        }
        return this.configured;
    }
}

export const transportPlatform: ITransportPlatform = new TransportPlatform();
