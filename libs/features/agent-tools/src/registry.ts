import type { AgentBackend, AgentImagesPort, AgentReplayRefusal, AgentSourceStatus } from './backend';
import { createEventLog } from './events';
import type { AgentEvent, AgentGapEvent, AgentMessageEvent } from './events';
import { assertAuthorized } from './gate';
import { createLimiter } from './limiter';
import { READ_RATE_LIMIT, allowsRoom } from './settings';
import type { Settings } from './settings';
import { createSocketEventLog } from './socketEvents';
import type { SocketEventLog } from './socketEvents';
import { eventTools } from './tools/eventTools';
import { imageTools } from './tools/imageTools';
import { readTools } from './tools/readTools';
import { socketTools } from './tools/socketTools';
import { writeTools } from './tools/writeTools';
import { POSTS, READ_ONLY } from './toolTypes';
import type { ToolAnnotations, ToolContext, ToolDef } from './toolTypes';
import { AgentToolError } from './errors';
import { wrapUntrusted } from './untrusted';

export interface AgentToolsOptions {
    backend: AgentBackend;
    getSettings: () => Settings;
    images?: AgentImagesPort;
    now?: () => number;
    socketEvents?: SocketEventLog;
}

export interface AgentTools {
    tools: ToolDef[];
    onEvent(listener: (event: AgentEvent) => void): () => void;
    replay(channelId: string, after: number): Promise<AgentReplayed>;
    status(): AgentSourceStatus | undefined;
    dispose(): void;
}

export type AgentReplayedEvent = Omit<AgentMessageEvent, 'seq'> | Omit<AgentGapEvent, 'seq'>;

export interface AgentReplayed {
    head: number | null;
    reason?: AgentReplayRefusal;
    events: AgentReplayedEvent[];
}

export const createAgentTools = (options: AgentToolsOptions): AgentTools => {
    const { backend, getSettings } = options;
    const now = options.now ?? Date.now;
    const writes = createLimiter();
    const reads = createLimiter();

    const events = createEventLog({
        me: () => backend.cloud().me,
        isRoomAllowed: channelId => allowsRoom(getSettings(), channelId),
    });
    const unsubscribe = backend.subscribe(incoming => events.push(incoming), {
        onGap: gap => events.pushGap(gap),
        onStatus: status => events.pushStatus(status),
        includeOwn: true,
    });

    const context: ToolContext = {
        backend,
        ...(options.images ? { images: options.images } : {}),
        events,
        socketEvents: options.socketEvents ?? createSocketEventLog(),
        settings: getSettings,
        authorize(action) {
            const settings = getSettings();
            assertAuthorized(settings, action, writes, now());
            return settings;
        },
        meter() {
            if (!reads.tryAcquire(READ_RATE_LIMIT, now())) {
                throw new AgentToolError('rate_limited', 'Too many reads. Wait before asking again.');
            }
        },
    };

    const annotate =
        (annotations: ToolAnnotations) =>
        (tool: ToolDef): ToolDef => ({ ...tool, annotations: tool.annotations ?? annotations });
    const tools = [
        ...readTools(context).map(annotate(READ_ONLY)),
        ...writeTools(context).map(annotate(POSTS)),
        ...imageTools(context).map(annotate(POSTS)),
        ...eventTools(context).map(annotate(READ_ONLY)),
        ...socketTools(context).map(annotate(READ_ONLY)),
    ].map(
        (tool): ToolDef => ({
            ...tool,
            handler: async params => wrapUntrusted(await tool.handler(params)),
        })
    );

    const replay = async (channelId: string, after: number): Promise<AgentReplayed> => {
        const isReadable = (): boolean => getSettings().tier !== 'off' && allowsRoom(getSettings(), channelId);
        const unreadable: AgentReplayed = { head: null, reason: 'not-readable', events: [] };
        if (!isReadable() || !unsubscribe.replay) return unreadable;
        const { head, reason, messages, gaps } = await unsubscribe.replay(channelId, after);
        if (!isReadable()) return unreadable;
        const replayed: AgentReplayedEvent[] = gaps.map(gap => ({ kind: 'gap', gap }));
        for (const incoming of messages) {
            const event = events.classify(incoming);
            if (event) replayed.push(event);
        }
        return { head, ...(reason ? { reason } : {}), events: replayed };
    };

    return {
        tools,
        onEvent: listener => events.listen(listener),
        replay,
        status: () => events.status(),
        dispose: unsubscribe,
    };
};
