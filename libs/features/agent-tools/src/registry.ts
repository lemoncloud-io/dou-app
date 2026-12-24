import type { AgentBackend } from './backend';
import { createEventLog } from './events';
import type { AgentEvent } from './events';
import { assertAuthorized } from './gate';
import { createLimiter } from './limiter';
import { READ_RATE_LIMIT, allowsRoom } from './settings';
import type { Settings } from './settings';
import { createSocketEventLog } from './socketEvents';
import type { SocketEventLog } from './socketEvents';
import { eventTools } from './tools/eventTools';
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
    now?: () => number;
    socketEvents?: SocketEventLog;
}

export interface AgentTools {
    tools: ToolDef[];
    onEvent(listener: (event: AgentEvent) => void): () => void;
    dispose(): void;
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
        ...eventTools(context).map(annotate(READ_ONLY)),
        ...socketTools(context).map(annotate(READ_ONLY)),
    ].map(
        (tool): ToolDef => ({
            ...tool,
            handler: async params => wrapUntrusted(await tool.handler(params)),
        })
    );

    return { tools, onEvent: listener => events.listen(listener), dispose: unsubscribe };
};
