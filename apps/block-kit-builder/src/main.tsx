import { StrictMode } from 'react';

import * as ReactDOM from 'react-dom/client';

import { hostProfile, webClient } from '@chatic/bridge-client';
import { type Theme, ThemeProvider } from '@chatic/design-system-theme';

import { App } from './app/app';
import './syntax.css';

const postThemeToShell = (theme: Theme): void => {
    if (hostProfile().bridge === null) return;
    webClient.post({ type: 'SavePreference', data: { key: 'theme', value: theme } });
};

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);

root.render(
    <StrictMode>
        <ThemeProvider defaultTheme="system" onThemeChange={postThemeToShell}>
            <App />
        </ThemeProvider>
    </StrictMode>
);
