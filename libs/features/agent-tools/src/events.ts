import type { AgentCoverageGap, AgentIncoming, AgentMessage } from './backend';

export type EventKind = 'mention' | 'dm' | 'thread_reply' | 'room';

export interface AgentMessageEvent {
    seq: number;
    kind: EventKind;
    message: AgentMessage & { kinds: EventKind[] };
}

export interface AgentGapEvent {
    seq: number;
    kind: 'gap';
    gap: AgentCoverageGap;
}

export type AgentEvent = AgentMessageEvent | AgentGapEvent;

export const isGapEvent = (event: AgentEvent): event is AgentGapEvent => event.kind === 'gap';

export interface EventPage {
    events: AgentEvent[];
    cursor: number;
    lost?: { from: number; to: number };
}

export interface EventQuery {
    since: number;
    limit: number;
    tail?: boolean;
}

export interface EventLogOptions {
    me: string;
    isRoomAllowed: (channelId: string) => boolean;
    capacity?: number;
}

export interface EventLog {
    push(incoming: AgentIncoming): void;
    pushGap(gap: AgentCoverageGap): void;
    since(query: EventQuery): EventPage;
    wait(query: EventQuery, timeoutMs: number): Promise<EventPage>;
    listen(listener: (event: AgentEvent) => void): () => void;
}

const DEFAULT_CAPACITY = 500;

const kindsOf = (incoming: AgentIncoming, options: EventLogOptions): EventKind[] => {
    const { message } = incoming;
    if (message.ownerId === options.me) return [];
    const kinds: EventKind[] = [];
    if (message.mention.all || message.mention.userIds.includes(options.me)) kinds.push('mention');
    if (incoming.isDirect) kinds.push('dm');
    if (incoming.repliesToMe) kinds.push('thread_reply');
    if (options.isRoomAllowed(message.channelId)) kinds.push('room');
    return kinds;
};

export const createEventLog = (options: EventLogOptions): EventLog => {
    const capacity = options.capacity ?? DEFAULT_CAPACITY;
    const entries: AgentEvent[] = [];
    const roomOf = (entry: AgentEvent): string => (isGapEvent(entry) ? entry.gap.channelId : entry.message.channelId);
    const visible = (entry: AgentEvent): boolean => options.isRoomAllowed(roomOf(entry));
    const waiters = new Set<() => void>();
    const listeners = new Set<(event: AgentEvent) => void>();
    let seq = 0;
    let evictedThrough = 0;
    const evictedOfRoom = new Map<string, number>();

    const evict = (entry: AgentEvent): void => {
        evictedThrough = entry.seq;
        evictedOfRoom.set(roomOf(entry), entry.seq);
    };

    const lostAfter = (since: number): { from: number; to: number } | undefined => {
        const to = Math.max(
            0,
            ...[...evictedOfRoom].filter(([room]) => options.isRoomAllowed(room)).map(([, last]) => last)
        );
        return to > since ? { from: since + 1, to } : undefined;
    };

    const record = (entry: AgentEvent): void => {
        entries.push(entry);
        if (entries.length > capacity) evict(entries.shift() as AgentEvent);
        [...waiters].forEach(wake => wake());
        if (!visible(entry)) return;
        [...listeners].forEach(listener => {
            try {
                listener(entry);
            } catch {
                listeners.delete(listener);
            }
        });
    };

    const read = ({ since, limit, tail }: EventQuery): EventPage => {
        const shown = entries.filter(visible);
        if (tail) {
            const events = shown.slice(-limit);
            return { events, cursor: events.length > 0 ? events[events.length - 1].seq : seq };
        }
        const asked = since > seq ? 0 : since;
        const from = Math.max(asked, evictedThrough);
        const events = shown.filter(entry => entry.seq > from).slice(0, limit);
        const lost = lostAfter(asked);
        return { events, cursor: events.length > 0 ? events[events.length - 1].seq : from, ...(lost ? { lost } : {}) };
    };

    return {
        push(incoming) {
            const kinds = kindsOf(incoming, options);
            if (kinds.length === 0) return;
            seq += 1;
            record({ seq, kind: kinds[0], message: { ...incoming.message, kinds } });
        },
        pushGap(gap) {
            seq += 1;
            record({ seq, kind: 'gap', gap });
        },
        listen(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        since: read,
        wait(query, timeoutMs) {
            const found = read(query);
            if (found.events.length > 0 || found.lost || timeoutMs <= 0) return Promise.resolve(found);
            return new Promise(resolve => {
                const finish = (): void => {
                    clearTimeout(timer);
                    waiters.delete(wake);
                    resolve(read(query));
                };
                const wake = (): void => {
                    const page = read(query);
                    if (page.events.length > 0 || page.lost) finish();
                };
                const timer = setTimeout(finish, timeoutMs);
                waiters.add(wake);
            });
        },
    };
};
