import type { AppRestart } from '@chatic/host-mobile';
import type { NativeRuntimeHost } from './nativeRuntimeHost';

export const SESSION_END_CLEAR_TIMEOUT_MS = 2_000;

export const restartOnSessionEnd = (
    host: Pick<NativeRuntimeHost, 'onSessionEnded'>,
    restart: Pick<AppRestart, 'restart'>,
    clearBeforeRestart: () => Promise<void> = () => Promise.resolve()
): (() => void) =>
    host.onSessionEnded(params => {
        const homeSearch = params.toString();
        const timeout = new Promise<void>(resolve => setTimeout(resolve, SESSION_END_CLEAR_TIMEOUT_MS));
        void Promise.race([clearBeforeRestart().catch(() => undefined), timeout]).then(() =>
            restart.restart({ reason: 'session-ended', homeSearch })
        );
    });
