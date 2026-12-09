export interface CustomUiStatus {
    active: boolean;
    root: string | null;
    error?: string;
}

export interface CustomUiApi {
    apply?: (zipUrl: string) => Promise<CustomUiStatus>;
    disable: () => Promise<CustomUiStatus>;
    status: () => Promise<CustomUiStatus>;
}

export interface LaunchAtLoginState {
    enabled: boolean;
    supported: boolean;
}

export interface LaunchAtLoginApi {
    get: () => Promise<LaunchAtLoginState>;
    set: (enabled: boolean) => Promise<LaunchAtLoginState>;
}

export interface DownloadDone {
    id?: string;
    name: string;
    state: 'completed' | 'interrupted';
}

export interface DownloadsApi {
    onDone: (listener: (done: DownloadDone) => void) => () => void;
    reveal: (id: string) => Promise<boolean>;
}

export type AgentTarget = 'claude-code' | 'claude-desktop' | 'codex';

export type AgentTier = 'off' | 'read' | 'write' | 'full';

export type AgentLanguage = 'en' | 'ko';

export type AgentEngineState =
    | { kind: 'absent' }
    | { kind: 'starting' }
    | { kind: 'serving' }
    | { kind: 'page'; reason: string };

export type AgentClientStatus = 'registered' | 'not-registered' | 'different' | 'not-installed' | 'unreadable';

export interface AgentConnectors {
    name: string;
    claudeCode: AgentClientStatus;
    claudeDesktop: AgentClientStatus;
    codex: AgentClientStatus;
}

export type AgentConnectResult = { connected: true; name: string; permissionsFailed?: true } | { conflict: true };

export interface AgentSettings {
    tier: AgentTier;
    allowRooms: string[];
    writeRooms?: string[];
    rateLimit: { perMinute: number; perHour: number };
}

export interface AgentSettingsChange {
    tier: AgentTier;
    allowRooms: string[];
    writeRooms: string[];
    perMinute: number;
    perHour: number;
}

export interface AgentRoom {
    id: string;
    title: string;
}

export interface AgentActivityEntry {
    id?: string;
    at: number;
    tool: string;
    kind: 'read' | 'post' | 'screen' | 'other';
    room?: string;
    ok: boolean;
    error?: string;
}

export type AgentRequest =
    | { action: 'state' }
    | { action: 'connectors' }
    | { action: 'copyCommand' }
    | { action: 'connect'; target: AgentTarget; replace?: boolean; language: AgentLanguage }
    | { action: 'disconnect'; target: AgentTarget }
    | { action: 'settings' }
    | { action: 'saveSettings'; settings: AgentSettingsChange; language: AgentLanguage }
    | { action: 'rooms' }
    | { action: 'activity' }
    | { action: 'deleteActivity'; ids: string[]; language: AgentLanguage }
    | { action: 'deleteActivity'; all: true; language: AgentLanguage };

export type AgentErrorCode =
    | 'untrusted'
    | 'bad_request'
    | 'unavailable'
    | 'not_running'
    | 'update_needed'
    | 'bad_params'
    | 'register_failed'
    | 'not_allowed'
    | 'error';

export type AgentResult<T = unknown> = { ok: true; value: T } | { ok: false; code: AgentErrorCode; message: string };

export interface AgentApi {
    request: (request: AgentRequest) => Promise<AgentResult>;
}

declare global {
    interface Window {
        electronAPI?: {
            appVersion: string;
            platform: string;
            customUi?: CustomUiApi;
            loginItem?: LaunchAtLoginApi;
            downloads?: DownloadsApi;
            agent?: AgentApi;
        };
    }
}

export const getCustomUiApi = (): CustomUiApi | undefined =>
    typeof window === 'undefined' ? undefined : window.electronAPI?.customUi;

export const getLoginItemApi = (): LaunchAtLoginApi | undefined =>
    typeof window === 'undefined' ? undefined : window.electronAPI?.loginItem;

export const getDownloadsApi = (): DownloadsApi | undefined =>
    typeof window === 'undefined' ? undefined : window.electronAPI?.downloads;

export const getAgentApi = (): AgentApi | undefined =>
    typeof window === 'undefined' ? undefined : window.electronAPI?.agent;

export interface ShellApp {
    appVersion: string;
    platform: string;
}

export const getShellApp = (): ShellApp | undefined => {
    const api = typeof window === 'undefined' ? undefined : window.electronAPI;
    return api ? { appVersion: api.appVersion, platform: api.platform } : undefined;
};
