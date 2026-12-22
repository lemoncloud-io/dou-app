export interface OnlineSignal {
    read(): boolean;
    subscribe(listener: () => void): () => void;
}

export interface DeviceEnvironment {
    appPlatform?: string;
    userAgent?: string;
    os?: string;
    deviceName?: string;
}

export type SocketEventType = 'open' | 'close' | 'error' | 'message';

export interface SocketLike {
    readonly readyState: number;
    send(data: string): void;
    close(code?: number, reason?: string): void;
    addEventListener(type: SocketEventType, listener: (event?: any) => void, options?: { once?: boolean }): void;
    removeEventListener(type: SocketEventType, listener: (event?: any) => void): void;
}

export interface SocketFactoryContext {
    url: string;
    protocols?: string | string[];
}

export interface TransportPlatformPorts {
    online: OnlineSignal;
    device(): DeviceEnvironment;
    createSocket(context: SocketFactoryContext): SocketLike;
}
