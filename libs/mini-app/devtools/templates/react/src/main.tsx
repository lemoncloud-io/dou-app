import { ChaticAppsError, connect } from '@lemoncloud/chatic-apps-sdk';
import { installChaticAppsMock, type MockPermission } from '@lemoncloud/chatic-apps-sdk/mock';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App, type Progress } from './App';
import { mockData } from './mockData';

/** A tag of index.html: the page says its name and permissions there, where the app reads them. */
const meta = (name: string) => document.querySelector(`meta[name="${name}"]`)?.getAttribute('content') ?? '';
const permissions = () =>
    meta('chatic:permissions')
        .split(',')
        .map(name => name.trim())
        .filter(Boolean) as MockPermission[];

const root = document.getElementById('app') as HTMLElement;

async function main() {
    if (import.meta.env.DEV) {
        installChaticAppsMock({ permissions: permissions(), data: mockData });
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
                <App apps={apps} name={meta('application-name') || document.title} progress={progress} />
            </StrictMode>
        );
    } catch (error) {
        const needsUpdate = error instanceof ChaticAppsError && error.code === 'UNSUPPORTED_PROTOCOL';
        root.textContent = needsUpdate ? 'This page needs an update.' : 'This page could not start.';
    }
}

void main();
