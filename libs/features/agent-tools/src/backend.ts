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

export interface AgentImage {
    file: File;
    width: number;
    height: number;
}

export interface AgentImagesPort {
    isAbsolute(path: string): boolean;
    read(paths: readonly string[]): Promise<AgentImage[]>;
}

export interface AgentImagesRequest extends AgentSendOptions {
    cloudId: string;
    channelId: string;
    images: readonly AgentImage[];
    text?: string;
}

export interface AgentImagesSent {
    message: AgentMessage;
    failedIndexes: number[];
}

export interface AgentIncoming {
    message: AgentMessage;
    isDirect: boolean;
    repliesToMe: boolean;
    mentionsMe?: boolean;
    isOwn?: boolean;
    cloudId?: string;
}

export interface AgentCoverageGap {
    channelId: string;
    from: number;
    to: number;
    reason: 'capped' | 'unread';
    cloudId?: string;
}

export interface AgentScope {
    cloudId: string;
    userId: string;
}

export type AgentSourceState = 'catching-up' | 'ready' | 'disconnected' | 'invalidated';

export type AgentInvalidation = 'signed-out' | 'account-changed' | 'cloud-changed' | 'room-left';

export interface AgentSourceStatus {
    state: AgentSourceState;
    scope: AgentScope;
    reason?: AgentInvalidation;
    channelId?: string;
}

export type AgentReplayRefusal = 'not-ready' | 'not-watched' | 'not-readable';

export interface AgentReplay {
    head: number | null;
    reason?: AgentReplayRefusal;
    messages: AgentIncoming[];
    gaps: AgentCoverageGap[];
}

export interface AgentSubscription {
    (): void;
    replay?(channelId: string, after: number): Promise<AgentReplay>;
}

export interface AgentSubscribeOptions {
    onGap?(gap: AgentCoverageGap): void;
    onStatus?(status: AgentSourceStatus): void;
    includeOwn?: boolean;
}

export interface AgentBackend {
    cloud(): AgentCloud;
    rooms(): Promise<AgentRoom[]>;
    messages(channelId: string, page: { limit: number; before?: number }): Promise<AgentMessage[]>;
    send(channelId: string, text: string, options: AgentSendOptions): Promise<AgentMessage>;
    sendImages?(request: AgentImagesRequest): Promise<AgentImagesSent>;
    react(channelId: string, chatId: string, emoji: string, on: boolean): Promise<void>;
    search(query: AgentSearchQuery): Promise<AgentSearchResult>;
    members(channelId: string): Promise<AgentMember[]>;
    subscribe(listener: (incoming: AgentIncoming) => void, options?: AgentSubscribeOptions): AgentSubscription;
}
