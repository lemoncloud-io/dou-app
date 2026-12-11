import { createSocketEventLog } from '@chatic/agent-tools';
import type { SocketEventLog } from '@chatic/agent-tools';
import { transportNode } from '@chatic/runtime-node';
import type { NodeAdapter, NodeWebSocketConstructor } from '@chatic/runtime-node';

import type { Stage } from '../stage/presets';
import { faultTransport } from './faultTransport';
import { createNetSwitch, netFaultsAllowed } from './netSwitch';
import type { NetSwitch } from './netSwitch';

export interface EngineNet {
    net: NetSwitch;
    socketEvents: SocketEventLog;
}

export const createEngineNet = (stage: Stage | undefined, env: Record<string, string | undefined>): EngineNet => ({
    net: createNetSwitch({ allowed: netFaultsAllowed(stage, env) }),
    socketEvents: createSocketEventLog(),
});

export const faultTransportNode = (
    { net, socketEvents }: EngineNet,
    WebSocket?: NodeWebSocketConstructor
): NodeAdapter<'transport'> => {
    const base = transportNode(WebSocket ? { WebSocket } : {});
    return {
        ...base,
        create: async context => faultTransport(await base.create(context), { net, log: socketEvents }),
    };
};
