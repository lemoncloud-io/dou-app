export interface AgentCloud {
    id: string;
    me: string;
}

export interface AgentRoom {
    id: string;
    title: string;
    stereo: string;
    memberIds: string[];
    chatNo: number;
    unread: number;
}

export interface AgentMessage {
    id: string;
    channelId: string;
    chatNo: number;
    ownerId: string;
    ownerName: string;
    content: string;
    stereo?: string;
    parentId: string | null;
    subType?: string;
    mention: { userIds: string[]; all: boolean };
    createdAt: number;
}

export interface AgentMember {
    userId: string;
    name: string;
    role: string;
    left: boolean;
}

export interface AgentSearchQuery {
    channelId: string;
    keyword: string;
    since?: number;
    until?: number;
    limit: number;
}

export interface AgentSearchHit {
    message: AgentMessage;
    source: 'local' | 'relay';
}

export interface AgentSearchResult {
    hits: AgentSearchHit[];
    relayError?: string;
    localOnly?: boolean;
}

export interface AgentSendOptions {
    parentId?: string;
    mentionUserIds?: string[];
}

export interface AgentIncoming {
    message: AgentMessage;
    isDirect: boolean;
    repliesToMe: boolean;
    mentionsMe?: boolean;
    isOwn?: boolean;
}

export interface AgentCoverageGap {
    channelId: string;
    from: number;
    to: number;
    reason: 'capped' | 'unread';
}

export interface AgentSubscribeOptions {
    onGap?(gap: AgentCoverageGap): void;
    includeOwn?: boolean;
}

export interface AgentBackend {
    cloud(): AgentCloud;
    rooms(): Promise<AgentRoom[]>;
    messages(channelId: string, page: { limit: number; before?: number }): Promise<AgentMessage[]>;
    send(channelId: string, text: string, options: AgentSendOptions): Promise<AgentMessage>;
    react(channelId: string, chatId: string, emoji: string, on: boolean): Promise<void>;
    search(query: AgentSearchQuery): Promise<AgentSearchResult>;
    members(channelId: string): Promise<AgentMember[]>;
    subscribe(listener: (incoming: AgentIncoming) => void, options?: AgentSubscribeOptions): () => void;
}
