export interface AuthPlatformPorts {
    currentSearch(): string;
    leaveToHome(query: string): void;
}
