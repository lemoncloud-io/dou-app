import { useEffect } from 'react';

import { ErrorBoundary } from 'react-error-boundary';

import { runtime } from '@chatic/runtime-react';

import { metricsCollector } from '../metrics/MetricsCollector';
import { useDebugMode } from '../hooks';
import { debugOverlayActions, useDebugOverlayState } from './overlayStore';
import { DebugLauncher } from './DebugLauncher';
import { DebugPanel } from './DebugPanel';

function MetricsSocketReporter() {
    const socketState = runtime.connection.useRuntimeSocketState();
    useEffect(() => {
        metricsCollector.reportSocketState(socketState.state);
    }, [socketState.state]);
    return null;
}

export const DebugOverlayHost = () => {
    const { isEnabled } = useDebugMode();
    const { isOpen } = useDebugOverlayState();

    if (!isEnabled) return null;

    return (
        <ErrorBoundary FallbackComponent={OverlayCrashNotice}>
            <MetricsSocketReporter />
            {!isOpen && <DebugLauncher onOpen={() => debugOverlayActions.open()} />}
            {isOpen && <DebugPanel />}
        </ErrorBoundary>
    );
};

const OverlayCrashNotice = ({ error }: { error: Error }) => (
    <div className="fixed bottom-4 right-4 z-50 max-w-[80vw] rounded-md border border-destructive bg-background p-3 font-mono text-xs text-destructive shadow-md">
        debug overlay crashed: {error.message}
    </div>
);
