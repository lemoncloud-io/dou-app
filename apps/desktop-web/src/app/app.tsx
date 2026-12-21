import { Suspense } from 'react';
import { I18nextProvider } from 'react-i18next';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { hostProfile, webClient } from '@chatic/bridge-client';
import { type Theme, ThemeProvider } from '@chatic/design-system-theme';
import { runtime } from '@chatic/runtime-react';

import i18n from '../i18n';
import { DesktopRuntime } from './runtime';
import { AppErrorBoundary, RouteFallback } from './shared';
import { deviceStore } from './storage';

const postThemeToShell = (theme: Theme): void => {
    if (hostProfile().bridge === null) return;
    webClient.post({ type: 'SavePreference', data: { key: 'theme', value: theme } });
};

const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: Infinity,
            retry: 1,
        },
    },
});

export function App() {
    const { isAuthenticated } = runtime.session.useSessionAuth();

    const bootFallback = <RouteFallback pathname={window.location.pathname} isAuthenticated={isAuthenticated} />;

    return (
        <I18nextProvider i18n={i18n}>
            <QueryClientProvider client={queryClient}>
                <ThemeProvider defaultTheme="system" storage={deviceStore} onThemeChange={postThemeToShell}>
                    <AppErrorBoundary>
                        <Suspense fallback={bootFallback}>
                            <DesktopRuntime />
                        </Suspense>
                    </AppErrorBoundary>
                </ThemeProvider>
            </QueryClientProvider>
        </I18nextProvider>
    );
}

export default App;
