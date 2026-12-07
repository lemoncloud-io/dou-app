import type {
    AppMessageError,
    RuntimeCallPayload,
    RuntimeHelloPayload,
    RuntimeSubscribePayload,
    RuntimeUnsubscribePayload,
} from '@chatic/bridge-messages';
import { createRuntimeBridgeHost } from '@chatic/runtime/remote';
import type { RuntimeHostAnswer, RuntimeHostSend, RuntimePayloadSample } from '@chatic/runtime/remote';

import type { NodeRuntimeHost } from './nodeRuntimeHost';
import { readEngineSessionOwner, sessionOwnerChangeRefusal } from './sessionOwner';

export const RUNTIME_BRIDGE_REQUESTS = [
    'RuntimeHello',
    'RuntimeCall',
    'RuntimeSubscribe',
    'RuntimeUnsubscribe',
    'FetchSessionOwner',
    'SetSessionOwner',
    'SetDefaultSessionOwner',
] as const;

export type RuntimeBridgeRequest = (typeof RUNTIME_BRIDGE_REQUESTS)[number];

export type RuntimeBridgeReply =
    | { type: `On${RuntimeBridgeRequest}`; success: true; data: unknown }
    | { type: `On${RuntimeBridgeRequest}`; success: false; error: AppMessageError };

export interface NodeRuntimeBridgeOptions {
    host: Pick<NodeRuntimeHost, 'start'>;
    send: RuntimeHostSend;
    onPayload?: (sample: RuntimePayloadSample) => void;
}

export interface NodeRuntimeBridge {
    answer(type: string, data: unknown): Promise<RuntimeBridgeReply | null>;
    dispose(): void;
}

export const isRuntimeBridgeRequest = (type: unknown): type is RuntimeBridgeRequest =>
    typeof type === 'string' && (RUNTIME_BRIDGE_REQUESTS as readonly string[]).includes(type);

const reply = (type: RuntimeBridgeRequest, answer: RuntimeHostAnswer<unknown>): RuntimeBridgeReply =>
    'failure' in answer
        ? { type: `On${type}`, success: false, error: answer.failure }
        : { type: `On${type}`, success: true, data: answer.value };

const ownerOf = (data: unknown): unknown => (data as { owner?: unknown } | null | undefined)?.owner;

export const createNodeRuntimeBridge = ({ host, send, onPayload }: NodeRuntimeBridgeOptions): NodeRuntimeBridge => {
    const bridge = createRuntimeBridgeHost({ engine: () => host.start(), send, onPayload });
    return {
        answer: async (type, data) => {
            if (!isRuntimeBridgeRequest(type)) return null;
            switch (type) {
                case 'RuntimeHello':
                    return reply(type, await bridge.hello(data as RuntimeHelloPayload));
                case 'RuntimeCall':
                    return reply(type, await bridge.call(data as RuntimeCallPayload));
                case 'RuntimeSubscribe':
                    return reply(type, await bridge.subscribe(data as RuntimeSubscribePayload));
                case 'RuntimeUnsubscribe':
                    return reply(type, bridge.unsubscribe(data as RuntimeUnsubscribePayload));
                case 'FetchSessionOwner':
                    return reply(type, { value: readEngineSessionOwner() });
                case 'SetSessionOwner':
                case 'SetDefaultSessionOwner':
                    return reply(type, { failure: sessionOwnerChangeRefusal(ownerOf(data)) });
            }
        },
        dispose: () => bridge.dispose(),
    };
};
