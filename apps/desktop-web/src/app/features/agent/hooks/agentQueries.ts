export const AGENT_POLL_MS = 3_000;

export const agentKeys = {
    all: ['agent'] as const,
    state: ['agent', 'state'] as const,
    connection: ['agent', 'connection'] as const,
    settings: ['agent', 'settings'] as const,
    rooms: ['agent', 'rooms'] as const,
    activity: ['agent', 'activity'] as const,
};
