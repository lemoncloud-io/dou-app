import { ChaticAppsError, connect, type ChaticApps } from '@lemoncloud/chatic-apps-sdk';
import { installChaticAppsMock, type MockPermission } from '@lemoncloud/chatic-apps-sdk/mock';

import manifest from '../public/.well-known/chatic-app.json';
import { mockData } from './mockData';

type Screen = 'home' | 'about';

const root = document.getElementById('app') as HTMLElement;

const button = (label: string, action: string, onClick: () => void) => {
    const element = document.createElement('button');
    element.textContent = label;
    element.dataset.action = action;
    element.addEventListener('click', onClick);
    return element;
};

const paragraph = (text: string) => {
    const element = document.createElement('p');
    element.textContent = text;
    return element;
};

async function start(apps: ChaticApps) {
    const applyTheme = (theme: string) => (document.documentElement.dataset.theme = theme);
    applyTheme(apps.context?.theme ?? 'light');
    apps.onContextChange(context => applyTheme(context.theme));

    let taps = Number(await apps.storage.get('taps').catch(() => 0)) || 0;
    const save = () => apps.storage.set('taps', taps).catch(() => undefined);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') void save();
    });

    const screens: Screen[] = ['home'];
    const syncBack = () => apps.onBack(screens.length > 1 ? back : null);

    function open(screen: Screen) {
        screens.push(screen);
        syncBack();
        render();
    }

    function back() {
        if (screens.length > 1) screens.pop();
        syncBack();
        render();
    }

    function render() {
        const screen = screens[screens.length - 1];
        const header = document.createElement('header');
        if (screens.length > 1) header.append(button('Back', 'back', back));
        const title = document.createElement('h1');
        title.textContent = screen === 'home' ? manifest.name : 'About';
        header.append(title);

        if (screen === 'home') {
            const tap = button('Tap', 'tap', () => {
                taps += 1;
                void save();
                render();
            });
            root.replaceChildren(
                header,
                paragraph(`Taps: ${taps}`),
                tap,
                button('About', 'about', () => open('about'))
            );
        } else {
            root.replaceChildren(header, paragraph('Tell your AI tool what this mini-app should do.'));
        }
    }

    syncBack();
    render();
}

async function main() {
    if (import.meta.env.DEV) {
        installChaticAppsMock({ permissions: manifest.permissions as MockPermission[], data: mockData });
    }
    try {
        await start(await connect());
    } catch (error) {
        const needsUpdate = error instanceof ChaticAppsError && error.code === 'UNSUPPORTED_PROTOCOL';
        root.textContent = needsUpdate ? 'This page needs an update.' : 'This page could not start.';
    }
}

void main();
