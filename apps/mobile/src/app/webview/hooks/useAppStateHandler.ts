import { useCallback, useEffect } from 'react';
import { useAppState } from '../../hooks';
import type { IAppBridgeHost } from '@chatic/bridge-host';
import type { AppBackgroundStatus, WebMessageData } from '@chatic/bridge-messages';
import { logger } from '../../services';

export const useAppStateHandler = (bridge: IAppBridgeHost | null, onDismissOverlay?: () => void) => {
    const { appState, isForeground, isBackground } = useAppState(nextAppState => {
        if (nextAppState === 'background') bridge?.dropUnackedEvents();
    });

    const handleDismissResumeOverlay = useCallback(
        async (_message: WebMessageData<'DismissResumeOverlay'>) => {
            logger.info('WEBVIEW', 'DismissResumeOverlay received from WebView repaint animation');
            onDismissOverlay?.();
            return {
                type: 'OnDismissResumeOverlay' as const,
                success: true,
                data: {},
            };
        },
        [onDismissOverlay]
    );

    useEffect(() => {
        if (!bridge || appState === 'unknown') {
            return;
        }

        bridge.pushEvent<'OnBackgroundStatusChanged'>({
            type: 'OnBackgroundStatusChanged',
            success: true,
            data: {
                status: appState as AppBackgroundStatus,
                isForeground,
                isBackground,
            },
        });
    }, [appState, bridge, isForeground, isBackground]);

    return {
        handleDismissResumeOverlay,
    };
};
