import type { AgentCoverageGap, AgentIncoming, AgentMessage, AgentSourceStatus } from './backend';

export type EventKind = 'mention' | 'dm' | 'thread_reply' | 'room';

export interface AgentMessageEvent {
    seq: number;
    kind: EventKind;
    message: AgentMessage & { kinds: EventKind[] };
    own?: true;
    cloudId?: string;
}

export interface AgentStatusEvent {
    seq: number;
    kind: 'status';
    status: AgentSourceStatus;
}

export interface AgentGapEvent {
    seq: number;
    kind: 'gap';
    gap: AgentCoverageGap;
}

export type AgentEvent = AgentMessageEvent | AgentGapEvent | AgentStatusEvent;

export const isGapEvent = (event: AgentEvent): event is AgentGapEvent => event.kind === 'gap';

export const isStatusEvent = (event: AgentEvent): event is AgentStatusEvent => event.kind === 'status';

export const isMessageEvent = (event: AgentEvent): event is AgentMessageEvent =>
    !isGapEvent(event) && !isStatusEvent(event);

export interface EventPage {
    events: AgentEvent[];
    cursor: number;
    lost?: { from: number; to: number };
    status?: AgentSourceStatus;
}

export interface EventQuery {
    since: number;
    limit: number;
    tail?: boolean;
    includeOwn?: boolean;
}

export interface EventLogOptions {
    me: () => string;
    isRoomAllowed: (channelId: string) => boolean;
    capacity?: number;
}

export interface EventLog {
    push(incoming: AgentIncoming): void;
    pushGap(gap: AgentCoverageGap): void;
    pushStatus(status: AgentSourceStatus): void;
    classify(incoming: AgentIncoming): Omit<AgentMessageEvent, 'seq'> | null;
    status(): AgentSourceStatus | undefined;
    since(query: EventQuery): EventPage;
    wait(query: EventQuery, timeoutMs: number): Promise<EventPage>;
    listen(listener: (event: AgentEvent) => void): () => void;
}

const DEFAULT_CAPACITY = 500;

const kindsOf = (incoming: AgentIncoming, options: EventLogOptions): EventKind[] => {
    const { message } = incoming;
    const kinds: EventKind[] = [];
    const mentionsMe = incoming.mentionsMe ?? (message.mention.all || message.mention.userIds.includes(options.me()));
    if (mentionsMe) kinds.push('mention');
    if (incoming.isDirect) kinds.push('dm');
    if (incoming.repliesToMe) kinds.push('thread_reply');
    if (options.isRoomAllowed(message.channelId)) kinds.push('room');
    return kinds;
};

export const createEventLog = (options: EventLogOptions): EventLog => {
    const capacity = options.capacity ?? DEFAULT_CAPACITY;
    const entries: AgentEvent[] = [];
    const EVERY_ROOM = '';
    const roomOf = (entry: AgentEvent): string => {
        if (isStatusEvent(entry)) return entry.status.channelId ?? EVERY_ROOM;
        return isGapEvent(entry) ? entry.gap.channelId : entry.message.channelId;
    };
    const allowed = (room: string): boolean => room === EVERY_ROOM || options.isRoomAllowed(room);
    const visible = (entry: AgentEvent): boolean => allowed(roomOf(entry));
    const waiters = new Set<() => void>();
    const listeners = new Set<(event: AgentEvent) => void>();
    let seq = 0;
    let evictedThrough = 0;
    const evictedOfRoom = new Map<string, number>();
    const evictedOwnOfRoom = new Map<string, number>();

    const evict = (entry: AgentEvent): void => {
        evictedThrough = entry.seq;
        const own = isMessageEvent(entry) && entry.own === true;
        (own ? evictedOwnOfRoom : evictedOfRoom).set(roomOf(entry), entry.seq);
    };

    const lostAfter = (since: number, includeOwn: boolean): { from: number; to: number } | undefined => {
        const evicted = includeOwn ? [...evictedOfRoom, ...evictedOwnOfRoom] : [...evictedOfRoom];
        const to = Math.max(0, ...evicted.filter(([room]) => allowed(room)).map(([, last]) => last));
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

    const isOwn = (incoming: AgentIncoming): boolean => incoming.isOwn ?? incoming.message.ownerId === options.me();

    let current: AgentSourceStatus | undefined;
    const classify = (incoming: AgentIncoming): Omit<AgentMessageEvent, 'seq'> | null => {
        const kinds = kindsOf(incoming, options);
        if (kinds.length === 0) return null;
        return {
            kind: kinds[0],
            message: { ...incoming.message, kinds },
            ...(isOwn(incoming) ? { own: true as const } : {}),
            ...(incoming.cloudId ? { cloudId: incoming.cloudId } : {}),
        };
    };

    const read = (query: EventQuery): EventPage => ({ ...page(query), ...(current ? { status: current } : {}) });

    const page = ({ since, limit, tail, includeOwn }: EventQuery): EventPage => {
        const shown = entries.filter(entry => visible(entry) && (includeOwn || !isMessageEvent(entry) || !entry.own));
        if (tail) {
            const events = shown.slice(-limit);
            return { events, cursor: events.length > 0 ? events[events.length - 1].seq : seq };
        }
        const asked = since > seq ? 0 : since;
        const from = Math.max(asked, evictedThrough);
        const events = shown.filter(entry => entry.seq > from).slice(0, limit);
        const lost = lostAfter(asked, includeOwn === true);
        return { events, cursor: events.length > 0 ? events[events.length - 1].seq : from, ...(lost ? { lost } : {}) };
    };

    return {
        push(incoming) {
            const event = classify(incoming);
            if (!event) return;
            seq += 1;
            record({ seq, ...event });
        },
        classify,
        status: () => current,
        pushGap(gap) {
            seq += 1;
            record({ seq, kind: 'gap', gap });
        },
        pushStatus(status) {
            if (status.state === 'invalidated' && !status.channelId) {
                const kept = entries.filter(isStatusEvent);
                entries.splice(0, entries.length, ...kept);
            }
            if (!status.channelId) current = status;
            seq += 1;
            record({ seq, kind: 'status', status });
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
