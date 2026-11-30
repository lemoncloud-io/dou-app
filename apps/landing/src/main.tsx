import { StrictMode } from 'react';
import * as ReactDOM from 'react-dom/client';

import './i18n';
import App from './app/app';

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);

root.render(
    <StrictMode>
        <App />
    </StrictMode>
);

requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove('prerender-stale')));
