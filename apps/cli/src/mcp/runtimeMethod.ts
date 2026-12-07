import { AgentToolError } from '@chatic/agent-tools';
import { createNodeRuntimeBridge } from '@chatic/runtime-node';
import type { NodeRuntimeBridge, NodeRuntimeHost } from '@chatic/runtime-node';

import type { RpcConnection, RpcMethod } from './server';

export const RUNTIME_METHOD = 'dou/runtime';
export const RUNTIME_PUSH = 'dou/runtime/push';
export const RUNTIME_HELD = 'dou/runtime/held';

const notification = (method: string, params: unknown): string => JSON.stringify({ jsonrpc: '2.0', method, params });

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

export const runtimeMethods = (host: NodeRuntimeHost): Record<string, RpcMethod> => {
    const bridges = new WeakMap<RpcConnection, NodeRuntimeBridge>();
    const watching = new WeakSet<RpcConnection>();

    const bridgeOf = (connection: RpcConnection): NodeRuntimeBridge => {
        const known = bridges.get(connection);
        if (known) return known;
        const bridge = createNodeRuntimeBridge({
            host,
            send: {
                event: data => connection.push(notification(RUNTIME_PUSH, { type: 'OnRuntimeEvent', data })),
                sessionChanged: data =>
                    connection.push(notification(RUNTIME_PUSH, { type: 'OnRuntimeSessionChanged', data })),
            },
        });
        bridges.set(connection, bridge);
        connection.onClose(() => bridge.dispose());
        return bridge;
    };

    const watch = (connection: RpcConnection): void => {
        if (watching.has(connection)) return;
        watching.add(connection);
        const stop = host.onHoldChange(held => connection.push(notification(RUNTIME_HELD, { held })));
        connection.onClose(stop);
    };

    return {
        [RUNTIME_METHOD]: async (params, connection) => {
            if (!connection) throw new AgentToolError('bad_params', `${RUNTIME_METHOD} needs a socket connection`);
            const request = isRecord(params) ? params : {};
            if (request.watch === true) {
                watch(connection);
                return { held: host.holdsSession() };
            }
            const answer = await bridgeOf(connection).answer(String(request.type), request.data);
            if (!answer) throw new AgentToolError('bad_params', `${String(request.type)} is not a runtime request`);
            return answer;
        },
    };
};
