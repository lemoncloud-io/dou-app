import { useSyncExternalStore } from 'react';

import { webClient } from '@chatic/bridge-client';
import type {
    OnAudioRecordingEndedPayload,
    OnAudioRecordingStartedPayload,
    StartAudioRecordingErrorCode,
} from '@chatic/bridge-messages';
import { logger } from '@chatic/logger';

import { shellCapabilities } from './shellCapabilities';

export const VOICE_MESSAGE_MAX_MS = 300_000;

const START_TIMEOUT_MS = 5 * 60_000;

const STOP_TIMEOUT_MS = 30_000;

export type StartRecordingResult =
    | { ok: true; started: OnAudioRecordingStartedPayload }
    | { ok: false; reason: StartAudioRecordingErrorCode | 'UNAVAILABLE' };

const codeOf = (error: unknown): string | undefined => (error as { code?: unknown })?.code as string | undefined;

const START_CODES: readonly string[] = ['PERMISSION_DENIED', 'BUSY', 'INTERNAL'];

export const audioRecorder = {
    isSupported: (): boolean => shellCapabilities.supports('StartAudioRecording'),

    async start(): Promise<StartRecordingResult> {
        try {
            const { data } = await webClient.request(
                { type: 'StartAudioRecording', data: { maxDurationMs: VOICE_MESSAGE_MAX_MS } },
                { timeoutMs: START_TIMEOUT_MS }
            );
            return { ok: true, started: data };
        } catch (error) {
            const code = codeOf(error);
            if (code === 'NOT_FOUND') return { ok: false, reason: 'UNAVAILABLE' };
            if (code === 'PERMISSION_DENIED') {
                logger.warn('chat.voice_permission_denied', 'The microphone permission was denied', {
                    error,
                    errorCode: code,
                });
            } else {
                logger.error('chat.voice_start_failed', 'A voice recording could not start', {
                    error,
                    errorCode: code,
                });
            }
            return {
                ok: false,
                reason: code && START_CODES.includes(code) ? (code as StartAudioRecordingErrorCode) : 'INTERNAL',
            };
        }
    },

    async stop(action: 'send' | 'cancel'): Promise<OnAudioRecordingEndedPayload | null> {
        try {
            const { data } = await webClient.request(
                { type: 'StopAudioRecording', data: { action } },
                { timeoutMs: STOP_TIMEOUT_MS }
            );
            return data;
        } catch (error) {
            const code = codeOf(error);
            if (code !== 'NOT_RECORDING') {
                logger.error('chat.voice_stop_failed', 'A voice recording could not be stopped', {
                    error,
                    errorCode: code,
                    data: { action },
                });
            }
            return null;
        }
    },

    onEnded: (handler: (ended: OnAudioRecordingEndedPayload) => void): (() => void) =>
        webClient.onEvent('OnAudioRecordingEnded', message => {
            if (message.success && message.data) handler(message.data);
        }),
};

export const useCanRecordAudio = (): boolean =>
    useSyncExternalStore(shellCapabilities.subscribe, audioRecorder.isSupported);
