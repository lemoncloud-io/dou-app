import { NativeEventEmitter, type NativeModule } from 'react-native';
import { ingestLogEntry } from '@chatic/logger';
import type { LogLevel } from '@chatic/logger';

interface NativeLogEventPayload {
    level?: string;
    tag?: string;
    message?: string;
    timestamp?: number;
    error?: string;
}

export interface NativeLoggerModule extends NativeModule {
    ready?: () => void;
}

const LEVELS: ReadonlySet<string> = new Set(['debug', 'info', 'warn', 'error']);

export const attachNativeLoggerBridge = (nativeLogger: NativeLoggerModule | null | undefined): (() => void) => {
    if (!nativeLogger) return () => undefined;

    const emitter = new NativeEventEmitter(nativeLogger);
    const subscription = emitter.addListener('ChaticNativeLog', (payload: NativeLogEventPayload) => {
        ingestLogEntry({
            level: (LEVELS.has(payload.level ?? '') ? payload.level : 'info') as LogLevel,
            tag: payload.tag ?? 'NATIVE',
            message: payload.message ?? '',
            timestamp: payload.timestamp ?? Date.now(),
            ...(payload.error !== undefined ? { error: payload.error } : {}),
            source: 'native',
            app: 'mobile',
        });
    });
    nativeLogger.ready?.();

    return () => subscription.remove();
};
