import { ChaticAppsError, connect } from '@lemoncloud/chatic-apps-sdk';
import { installChaticAppsMock, type MockPermission } from '@lemoncloud/chatic-apps-sdk/mock';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import manifest from '../public/.well-known/chatic-app.json';
import { App, type Progress } from './App';
import { mockData } from './mockData';

const root = document.getElementById('app') as HTMLElement;

async function main() {
    if (import.meta.env.DEV) {
        installChaticAppsMock({ permissions: manifest.permissions as MockPermission[], data: mockData });
    }
    try {
        const apps = await connect();
        const applyTheme = (theme: string) => (document.documentElement.dataset.theme = theme);
        applyTheme(apps.context?.theme ?? 'light');
        apps.onContextChange(context => applyTheme(context.theme));

        const progress: Progress = { taps: Number(await apps.storage.get('taps').catch(() => 0)) || 0 };
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                void apps.storage.set('taps', progress.taps).catch(() => undefined);
            }
        });

        createRoot(root).render(
            <StrictMode>
                <App apps={apps} name={manifest.name} progress={progress} />
            </StrictMode>
        );
    } catch (error) {
        const needsUpdate = error instanceof ChaticAppsError && error.code === 'UNSUPPORTED_PROTOCOL';
        root.textContent = needsUpdate ? 'This page needs an update.' : 'This page could not start.';
    }
}

void main();
