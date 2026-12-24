import { AgentToolError, isGapEvent, isStatusEvent } from '@chatic/agent-tools';
import type { AgentTools, SocketEventLog } from '@chatic/agent-tools';

import { EVENT_STREAMS } from './eventStreams';
import type { EventSink, EventStream, EventStreams, Subscription } from './eventStreams';
import type { RpcConnection, RpcMethod } from './server';

export const EVENTS_SUBSCRIBE = 'dou/events/subscribe';
export const EVENTS_UNSUBSCRIBE = 'dou/events/unsubscribe';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isStream = (value: unknown): value is EventStream => EVENT_STREAMS.some(stream => stream === value);

export const streamsOf = (input: unknown): EventStream[] => {
    const params = isRecord(input) ? input : {};
    const { streams } = params;
    const flagged = EVENT_STREAMS.filter(stream => params[stream] === true);
    if (streams === undefined) return flagged.length > 0 ? flagged : [...EVENT_STREAMS];
    if (!Array.isArray(streams) || streams.length === 0 || !streams.every(isStream)) {
        throw new AgentToolError('bad_params', `streams must be a non-empty list of ${EVENT_STREAMS.join(', ')}`);
    }
    return [...new Set(streams)];
};

const sinkOf = (connection: RpcConnection): EventSink => ({
    write: line => {
        if (connection.write) return connection.write(line);
        connection.push(line);
        return true;
    },
    onDrain: listener => {
        if (connection.onDrain) connection.onDrain(listener);
        else listener();
    },
});

export interface EventSources {
    agent: Pick<AgentTools, 'onEvent'>;
    socketEvents?: Pick<SocketEventLog, 'listen'>;
}

export const feedEventStreams = (streams: EventStreams, { agent, socketEvents }: EventSources): (() => void) => {
    const stops = [
        agent.onEvent(event => {
            if (isStatusEvent(event)) {
                const { channelId } = event.status;
                const data = { ...(channelId ? { roomId: channelId } : {}), kind: 'status', status: event.status };
                streams.publish('rooms', data, channelId);
                return;
            }
            if (isGapEvent(event)) {
                streams.publish(
                    'rooms',
                    { roomId: event.gap.channelId, kind: 'gap', gap: event.gap },
                    event.gap.channelId
                );
                return;
            }
            const { kinds, ...message } = event.message;
            const data = {
                roomId: message.channelId,
                kinds,
                ...(event.own ? { own: true } : {}),
                ...(event.cloudId ? { cloudId: event.cloudId } : {}),
                message,
            };
            streams.publish('rooms', data, message.channelId, event.own);
        }),
        ...(socketEvents
            ? [
                  socketEvents.listen(entry => {
                      streams.publish('socket', entry);
                      if (entry.kind === 'state') streams.publish('state', entry);
                  }),
              ]
            : []),
    ];
    return () => stops.forEach(stop => stop());
};

export const eventMethods = (streams: EventStreams): Record<string, RpcMethod> => {
    const open = new WeakMap<RpcConnection, Subscription>();
    const closers = new WeakMap<RpcConnection, () => void>();
    const end = (connection: RpcConnection, subscription: Subscription): void => {
        subscription.close();
        open.delete(connection);
        closers.get(connection)?.();
        closers.delete(connection);
    };
    const summary = (subscription: Subscription | undefined) => ({
        streams: subscription?.streams() ?? [],
        latest: streams.latest(),
        own: subscription?.includesOwn() ?? false,
    });
    return {
        [EVENTS_SUBSCRIBE]: async (input, connection) => {
            if (!connection) throw new AgentToolError('bad_params', 'subscribe needs a socket connection');
            const chosen = streamsOf(input);
            const own = isRecord(input) ? input.own : undefined;
            const existing = open.get(connection);
            if (existing) {
                existing.add(chosen);
                if (own !== undefined) existing.includeOwn(own === true);
                return summary(existing);
            }
            const subscription = streams.subscribe(sinkOf(connection), chosen);
            subscription.includeOwn(own === true);
            open.set(connection, subscription);
            const stop = connection.onClose(() => {
                subscription.close();
                open.delete(connection);
            });
            closers.set(connection, stop);
            return summary(subscription);
        },
        [EVENTS_UNSUBSCRIBE]: async (input, connection) => {
            const subscription = connection ? open.get(connection) : undefined;
            if (!subscription || !connection) return summary(undefined);
            const params = isRecord(input) ? input : {};
            if (params.streams === undefined) {
                end(connection, subscription);
                return summary(undefined);
            }
            subscription.remove(streamsOf(input));
            if (subscription.streams().length > 0) return summary(subscription);
            end(connection, subscription);
            return summary(undefined);
        },
    };
};
