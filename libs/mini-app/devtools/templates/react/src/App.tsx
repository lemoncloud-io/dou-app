import type { ChaticApps } from '@lemoncloud/chatic-apps-sdk';
import { useState } from 'react';

export type Screen = 'home' | 'about';

export interface Progress {
    taps: number;
}

interface AppProps {
    apps: ChaticApps;
    name: string;
    progress: Progress;
}

export function App({ apps, name, progress }: AppProps) {
    const [screens, setScreens] = useState<Screen[]>(['home']);
    const [taps, setTaps] = useState(progress.taps);

    const go = (next: Screen[]) => {
        setScreens(next);
        apps.onBack(next.length > 1 ? () => go(next.slice(0, -1)) : null);
    };

    const tap = () => {
        progress.taps = taps + 1;
        setTaps(progress.taps);
        void apps.storage.set('taps', progress.taps).catch(() => undefined);
    };

    const screen = screens[screens.length - 1];
    return (
        <>
            <header>
                {screens.length > 1 && (
                    <button data-action="back" onClick={() => go(screens.slice(0, -1))}>
                        Back
                    </button>
                )}
                <h1>{screen === 'home' ? name : 'About'}</h1>
            </header>
            {screen === 'home' ? (
                <>
                    <p>Taps: {taps}</p>
                    <button data-action="tap" onClick={tap}>
                        Tap
                    </button>
                    <button data-action="about" onClick={() => go([...screens, 'about'])}>
                        About
                    </button>
                </>
            ) : (
                <p>Tell your AI tool what this mini-app should do.</p>
            )}
        </>
    );
}
