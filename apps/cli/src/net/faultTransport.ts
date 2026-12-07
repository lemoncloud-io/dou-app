import type { SocketEventLog } from '@chatic/agent-tools';
import type { TransportPort } from '@chatic/ports';

import { faultSocket } from './faultSocket';
import type { NetSwitch } from './netSwitch';

const hostOf = (url: string): string | undefined => {
    try {
        return new URL(url).host || undefined;
    } catch {
        return undefined;
    }
};

export interface FaultTransportOptions {
    net: NetSwitch;
    log: Pick<SocketEventLog, 'record'>;
    now?: () => number;
    schedule?: (run: () => void, ms: number) => void;
}

export const faultTransport = (
    base: TransportPort,
    { net, log, now, schedule }: FaultTransportOptions
): TransportPort => {
    const seen = new Set<string>();
    let sockets = 0;
    return {
        device: () => base.device(),
        online: {
            read: () => base.online.read() && !net.state().offline,
            subscribe: listener => {
                const stopBase = base.online.subscribe(listener);
                const stopNet = net.onChange(listener);
                return () => {
                    stopBase();
                    stopNet();
                };
            },
        },
        createSocket: context => {
            sockets += 1;
            const host = hostOf(context.url);
            const key = host ?? '';
            const opening = seen.has(key) ? 'reconnecting' : 'connecting';
            seen.add(key);
            const open = net.state().offline ? null : () => base.createSocket(context);
            return faultSocket(open, {
                net,
                record: input => void log.record(input),
                socket: sockets,
                ...(host ? { host } : {}),
                opening,
                ...(now ? { now } : {}),
                ...(schedule ? { schedule } : {}),
            });
        },
    };
};
