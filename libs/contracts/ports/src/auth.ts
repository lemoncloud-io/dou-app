export interface AuthPlatformPorts {
    currentSearch(): string;
    leaveToHome(params: URLSearchParams): void;
}
