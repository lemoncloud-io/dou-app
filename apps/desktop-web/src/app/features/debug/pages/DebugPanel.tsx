import { useCallback, useState, type JSX } from 'react';

import { cn } from '@chatic/design-system-primitives';

import { useDebugModeStore, ResizablePanel } from '../../../shared';
import { DebugAuthPage } from './DebugAuthPage';
import { DebugBackfillPage } from './DebugBackfillPage';
import { DebugBadgeCountPage } from './DebugBadgeCountPage';
import { DebugChatPage } from './DebugChatPage';
import { DebugCloudsPage } from './DebugCloudsPage';
import { DebugCustomUiPage } from './DebugCustomUiPage';
import { DebugImagesPage } from './DebugImagesPage';
import { DebugStatePage } from './DebugStatePage';
import { DebugSyncPage } from './DebugSyncPage';

type TabId = 'state' | 'clouds' | 'sync' | 'backfill' | 'chat' | 'images' | 'badge' | 'customUi' | 'auth';

const TABS: { id: TabId; label: string }[] = [
    { id: 'state', label: 'State' },
    { id: 'clouds', label: 'Clouds' },
    { id: 'sync', label: 'Socket / Cache' },
    { id: 'backfill', label: 'Backfill' },
    { id: 'chat', label: 'Cache stream' },
    { id: 'images', label: 'Images' },
    { id: 'badge', label: 'OS badge' },
    { id: 'customUi', label: 'Custom UI' },
    ...(import.meta.env.DEV ? [{ id: 'auth' as const, label: 'Login' }] : []),
];

const PAGES: Record<TabId, () => JSX.Element> = {
    state: DebugStatePage,
    clouds: DebugCloudsPage,
    sync: DebugSyncPage,
    backfill: DebugBackfillPage,
    chat: DebugChatPage,
    images: DebugImagesPage,
    badge: DebugBadgeCountPage,
    customUi: DebugCustomUiPage,
    auth: DebugAuthPage,
};

export const DebugPanel = () => {
    const setOverlayOpen = useDebugModeStore(s => s.setOverlayOpen);
    const [active, setActive] = useState<TabId>('state');

    const close = useCallback(() => setOverlayOpen(false), [setOverlayOpen]);

    const ActivePage = PAGES[active];

    return (
        <ResizablePanel
            storageKey={'chatic.debugPanel.width'}
            resizeLabel="Resize debug panel"
            label="Debug panel"
            className="bg-background text-foreground"
            onClose={close}
        >
            <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3">
                <span className="text-micro font-bold uppercase tracking-widest text-primary">Debug</span>
                <button
                    type="button"
                    onClick={close}
                    className="ml-auto rounded-lg px-2 py-1 text-micro text-red-600 hover:bg-red-500/10 dark:text-red-400"
                >
                    Exit
                </button>
            </header>
            <nav className="scrollbar-hide flex shrink-0 gap-1 overflow-x-auto border-b border-border p-2">
                {TABS.map(tab => (
                    <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActive(tab.id)}
                        className={cn(
                            'whitespace-nowrap rounded-lg px-3 py-1.5 text-micro transition-colors',
                            active === tab.id
                                ? 'bg-primary/15 font-semibold text-primary'
                                : 'text-muted-foreground hover:bg-muted'
                        )}
                    >
                        {tab.label}
                    </button>
                ))}
            </nav>
            <main className="scrollbar-thin flex-1 overflow-y-auto">
                <ActivePage />
            </main>
        </ResizablePanel>
    );
};
