import { AgentToolError, isGapEvent, isStatusEvent } from '@chatic/agent-tools';
import type { AgentReplayed, AgentReplayedEvent, AgentTools, SocketEventLog } from '@chatic/agent-tools';

import { EVENT_STREAMS } from './eventStreams';
import type { EventSink, EventStream, EventStreams, ReplayedLine, Subscription } from './eventStreams';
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

const roomLine = (event: AgentReplayedEvent): Record<string, unknown> => {
    if (event.kind === 'gap') return { roomId: event.gap.channelId, kind: 'gap', gap: event.gap };
    const { kinds, ...message } = event.message;
    return {
        roomId: message.channelId,
        kinds,
        ...(event.own ? { own: true } : {}),
        ...(event.cloudId ? { cloudId: event.cloudId } : {}),
        message,
    };
};

export const feedEventStreams = (streams: EventStreams, { agent, socketEvents }: EventSources): (() => void) => {
    const stops = [
        agent.onEvent(event => {
            if (isStatusEvent(event)) {
                const { channelId } = event.status;
                const data = { ...(channelId ? { roomId: channelId } : {}), kind: 'status', status: event.status };
                streams.publish('rooms', data, channelId ? { roomId: channelId } : {});
                return;
            }
            if (isGapEvent(event)) {
                streams.publish('rooms', roomLine(event), { roomId: event.gap.channelId, chatNo: event.gap.to });
                return;
            }
            streams.publish('rooms', roomLine(event), {
                roomId: event.message.channelId,
                chatNo: event.message.chatNo,
                ...(event.own ? { own: true } : {}),
            });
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

export interface RoomStart {
    roomId: string;
    after?: number;
}

export const MAX_FOLLOWED_ROOMS = 100;

export const roomStartsOf = (input: unknown): RoomStart[] | undefined => {
    const rooms = isRecord(input) ? input.follow : undefined;
    if (rooms === undefined) return undefined;
    const fail = (): never => {
        throw new AgentToolError(
            'bad_params',
            `follow must be a list of at most ${MAX_FOLLOWED_ROOMS} room ids or { roomId, after? }, each room once, with after a whole number of 0 or more`
        );
    };
    if (!Array.isArray(rooms) || rooms.length === 0 || rooms.length > MAX_FOLLOWED_ROOMS) return fail();
    const starts = rooms.map((item): RoomStart => {
        if (typeof item === 'string' && item) return { roomId: item };
        if (!isRecord(item) || typeof item.roomId !== 'string' || !item.roomId) return fail();
        if (item.after === undefined) return { roomId: item.roomId };
        if (typeof item.after !== 'number' || !Number.isInteger(item.after) || item.after < 0) return fail();
        return { roomId: item.roomId, after: item.after };
    });
    if (new Set(starts.map(start => start.roomId)).size !== starts.length) return fail();
    return starts;
};

export interface FollowedRoom {
    roomId: string;
    head: number | null;
    replayed: number;
    reason?: AgentReplayed['reason'];
}

export type EventReplaySource = Pick<AgentTools, 'replay' | 'status'>;

export const eventMethods = (streams: EventStreams, source?: EventReplaySource): Record<string, RpcMethod> => {
    const open = new WeakMap<RpcConnection, Subscription>();
    const closers = new WeakMap<RpcConnection, () => void>();
    const end = (connection: RpcConnection, subscription: Subscription): void => {
        subscription.close();
        open.delete(connection);
        closers.get(connection)?.();
        closers.delete(connection);
    };
    const summary = (subscription: Subscription | undefined, followed?: FollowedRoom[]) => {
        const status = source?.status();
        return {
            streams: subscription?.streams() ?? [],
            latest: streams.latest(),
            own: subscription?.includesOwn() ?? false,
            ...(status ? { status } : {}),
            ...(followed ? { followed } : {}),
        };
    };
    const follow = async (subscription: Subscription, starts: RoomStart[]): Promise<FollowedRoom[]> => {
        if (!subscription.streams().includes('rooms')) {
            throw new AgentToolError('bad_params', 'follow needs the rooms stream');
        }
        const floors = new Map<string, number>();
        const lines: ReplayedLine[] = [];
        const followed: FollowedRoom[] = [];
        let isWaiting = false;
        subscription.hold();
        try {
            for (const { roomId, after } of starts) {
                if (subscription.isClosed()) break;
                const { head, reason, events }: AgentReplayed =
                    source && !isWaiting
                        ? await source.replay(roomId, after ?? Infinity)
                        : { head: null, reason: 'not-ready', events: [] };
                isWaiting = isWaiting || reason === 'not-ready';
                const shown = events.filter(event => event.kind === 'gap' || !event.own || subscription.includesOwn());
                if (head !== null) floors.set(roomId, after === undefined ? 0 : Math.max(head, after));
                else if (reason === 'not-ready') floors.set(roomId, Infinity);
                shown.forEach(event => lines.push({ roomId, data: roomLine(event) }));
                followed.push({
                    roomId,
                    head,
                    replayed: shown.filter(event => event.kind !== 'gap').length,
                    ...(reason ? { reason } : {}),
                });
            }
        } finally {
            subscription.follow(floors, lines);
        }
        return followed;
    };
    return {
        [EVENTS_SUBSCRIBE]: async (input, connection) => {
            if (!connection) throw new AgentToolError('bad_params', 'subscribe needs a socket connection');
            const chosen = streamsOf(input);
            const starts = roomStartsOf(input);
            const own = isRecord(input) ? input.own : undefined;
            const existing = open.get(connection);
            if (existing) {
                existing.add(chosen);
                if (own !== undefined) existing.includeOwn(own === true);
                return summary(existing, starts ? await follow(existing, starts) : undefined);
            }
            const subscription = streams.subscribe(sinkOf(connection), chosen);
            subscription.includeOwn(own === true);
            open.set(connection, subscription);
            const stop = connection.onClose(() => {
                subscription.close();
                open.delete(connection);
            });
            closers.set(connection, stop);
            return summary(subscription, starts ? await follow(subscription, starts) : undefined);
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
