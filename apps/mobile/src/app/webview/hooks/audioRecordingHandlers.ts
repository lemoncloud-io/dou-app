import type { IAppBridgeHost } from '@chatic/bridge-host';
import type {
    StartAudioRecordingErrorCode,
    StartAudioRecordingPermissionDetails,
    StopAudioRecordingErrorCode,
    WebMessageData,
    WebMessageHandlerResponse,
} from '@chatic/bridge-messages';
import type { IAudioRecorderBridge } from '../../bridge';
import type { ILogService, IPermissionService } from '../../services';
import { toError } from './attachmentPickerHandlers';

export const AUDIO_RECORDING_MAX_MS = 300_000;

const START_CODES: readonly string[] = ['PERMISSION_DENIED', 'BUSY', 'INTERNAL'];
const STOP_CODES: readonly string[] = ['NOT_RECORDING', 'INVALID'];
const ACTIONS: readonly string[] = ['send', 'cancel'];

export const recordingLimit = (requested: unknown): number =>
    typeof requested === 'number' && Number.isFinite(requested) && requested > 0
        ? Math.min(requested, AUDIO_RECORDING_MAX_MS)
        : AUDIO_RECORDING_MAX_MS;

export const createAudioRecordingHandlers = (
    bridge: IAppBridgeHost,
    recorder: IAudioRecorderBridge,
    permissions: IPermissionService,
    logger: ILogService
) => {
    const handleStartAudioRecording = async (
        message: WebMessageData<'StartAudioRecording'>
    ): Promise<WebMessageHandlerResponse<'StartAudioRecording'>> => {
        const fail = (code: StartAudioRecordingErrorCode, text: string) => ({
            type: 'OnAudioRecordingStarted' as const,
            success: false,
            error: { code, message: text },
        });

        const access = (await permissions.check('MICROPHONE')) ? 'GRANTED' : await permissions.request('MICROPHONE');
        if (access !== 'GRANTED') {
            logger.info('DEVICE', 'StartAudioRecording: no microphone permission');
            const details: StartAudioRecordingPermissionDetails = { canAskAgain: access === 'DENIED' };
            const refusal = fail('PERMISSION_DENIED', 'microphone permission is not granted');
            return { ...refusal, error: { ...refusal.error, details } };
        }

        try {
            const data = await recorder.start(recordingLimit(message.data?.maxDurationMs));
            logger.info('DEVICE', `StartAudioRecording: started, limit ${data.maxDurationMs}ms`);
            return { type: 'OnAudioRecordingStarted' as const, success: true, data };
        } catch (e) {
            const error = toError<StartAudioRecordingErrorCode>(e, START_CODES, 'INTERNAL');
            logger.warn('DEVICE', `StartAudioRecording failed: ${error.code}`);
            return fail(error.code, error.message);
        }
    };

    const handleStopAudioRecording = async (
        message: WebMessageData<'StopAudioRecording'>
    ): Promise<WebMessageHandlerResponse<'StopAudioRecording'>> => {
        const action = message.data?.action;
        if (typeof action !== 'string' || !ACTIONS.includes(action)) {
            return {
                type: 'OnAudioRecordingEnded' as const,
                success: false,
                error: { code: 'INVALID' as const, message: 'action must be send or cancel' },
            };
        }
        try {
            const data = await recorder.stop(action as 'send' | 'cancel');
            logger.info(
                'DEVICE',
                `StopAudioRecording ${action}: ${data.reason}${'durationMs' in data ? ` ${data.durationMs}ms` : ''}`
            );
            return { type: 'OnAudioRecordingEnded' as const, success: true, data };
        } catch (e) {
            const code = (e as { code?: unknown })?.code;
            if (typeof code !== 'string' || !STOP_CODES.includes(code)) {
                logger.warn('DEVICE', `StopAudioRecording failed: ${typeof code === 'string' ? code : 'unknown'}`);
                return { type: 'OnAudioRecordingEnded' as const, success: true, data: { reason: 'INTERNAL' as const } };
            }
            const error = toError<StopAudioRecordingErrorCode>(e, STOP_CODES, 'NOT_RECORDING');
            logger.warn('DEVICE', `StopAudioRecording failed: ${error.code}`);
            return { type: 'OnAudioRecordingEnded' as const, success: false, error };
        }
    };

    const relayEndedEvents = () =>
        recorder.subscribe(ended => {
            logger.info('DEVICE', `AudioRecording ended by the shell: ${ended.reason}`);
            bridge.pushEvent<'OnAudioRecordingEnded'>({ type: 'OnAudioRecordingEnded', success: true, data: ended });
        });

    return { handleStartAudioRecording, handleStopAudioRecording, relayEndedEvents };
};
