import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import type { DomainChannel } from '@chatic/runtime-react';
import { TooltipProvider } from '@chatic/design-system-primitives';

import '../../../../../i18n';

import {
    myThreadKey,
    useMentionsStore,
    useMyThreadsStore,
    useNotificationsPanelStore,
    type MentionItem,
} from '../../../../shared';
import { NotificationsPanel } from './NotificationsPanel';

const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter>
        <TooltipProvider>{children}</TooltipProvider>
    </MemoryRouter>
);

const NOW = new Date(2026, 9, 20, 15, 0).getTime();
const HOUR = 3_600_000;

const item = (id: string, over: Partial<MentionItem> = {}): MentionItem => ({
    id,
    cloudId: 'cloud-1',
    channelId: 'C1',
    chatNo: 5,
    content: `${id} body`,
    ownerName: 'Ada',
    placeId: 'P1',
    createdAt: NOW - HOUR,
    ...over,
});

const seed = (...items: MentionItem[]) =>
    useMentionsStore.setState({ items: Object.fromEntries(items.map(entry => [entry.id, entry])) });

const CHANNELS = [{ id: 'C1', name: 'general' }] as DomainChannel[];

const renderPanel = (onSelect = vi.fn(), { currentPlaceId = 'P1', placeScope = new Set(['P1']) } = {}) =>
    render(
        <NotificationsPanel
            cloudId="cloud-1"
            channels={CHANNELS}
            currentPlaceId={currentPlaceId}
            placeScope={placeScope}
            onSelect={onSelect}
        />,
        { wrapper }
    );

const lingerTimer = () => {
    const handles: unknown[] = [];
    const set = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
        const handle = set(fn, ms);
        if (ms === 3000) handles.push(handle);
        return handle;
    }) as typeof setTimeout);
    const clear = vi.spyOn(globalThis, 'clearTimeout');
    return {
        cleared: () => handles.length === 1 && clear.mock.calls.some(([handle]) => handle === handles[0]),
    };
};

const listed = () => screen.queryAllByRole('listitem').map(card => card.textContent ?? '');

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(NOW);
    useMentionsStore.setState({ items: {} });
    useMyThreadsStore.setState({ threads: {} });
    useNotificationsPanelStore.setState({
        openedId: null,
        tab: 'all',
        unreadOnly: false,
        sort: 'newest',
        scanningCid: null,
    });
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('NotificationsPanel tabs', () => {
    it('badges each tab with its unread count', () => {
        seed(
            item('mention', { kind: 'direct' }),
            item('dm', { kind: 'dm' }),
            item('reply', { kind: 'reply', parentId: '3' }),
            item('read', { kind: 'direct', readAt: NOW })
        );
        renderPanel();

        expect(within(screen.getByRole('tab', { name: /All/ })).getByText('3')).toBeTruthy();
        expect(within(screen.getByRole('tab', { name: /Mentions/ })).getByText('1')).toBeTruthy();
        expect(within(screen.getByRole('tab', { name: /Threads/ })).getByText('1')).toBeTruthy();
    });

    it('names what a tab badge counts', () => {
        seed(item('mention', { kind: 'direct' }));
        renderPanel();

        expect(screen.getByRole('tab', { name: /^All\s*, 1 unread$/ })).toBeTruthy();
    });

    it('lists only the chosen tab', () => {
        seed(item('mention', { kind: 'direct' }), item('dm', { kind: 'dm' }));
        renderPanel();

        fireEvent.mouseDown(screen.getByRole('tab', { name: /DM/ }), { button: 0 });

        expect(listed()).toEqual([expect.stringContaining('dm body')]);
    });
});

describe('NotificationsPanel filter and sort', () => {
    it('hides read items while the unread filter is on', () => {
        seed(item('unread'), item('read', { readAt: NOW, createdAt: NOW - 2 * HOUR }));
        renderPanel();

        const filter = screen.getByRole('button', { name: 'Unread' });
        fireEvent.click(filter);

        expect(filter.getAttribute('aria-pressed')).toBe('true');
        expect(listed()).toEqual([expect.stringContaining('unread body')]);
    });

    it('turns the order around from the sort menu', () => {
        seed(item('newer'), item('older', { createdAt: NOW - 2 * HOUR }));
        renderPanel();
        expect(listed()).toEqual([expect.stringContaining('newer'), expect.stringContaining('older')]);

        fireEvent.keyDown(screen.getByRole('button', { name: 'Sort: Newest' }), { key: 'Enter' });
        fireEvent.click(screen.getByRole('menuitemradio', { name: 'Oldest' }));

        expect(listed()).toEqual([expect.stringContaining('older'), expect.stringContaining('newer')]);
        expect(screen.getByRole('button', { name: 'Sort: Oldest' })).toBeTruthy();
    });

    it('heads each day of items with its date', () => {
        seed(item('today'), item('yesterday', { createdAt: NOW - 24 * HOUR }));
        renderPanel();

        expect(screen.getByRole('heading', { name: 'Today' })).toBeTruthy();
        expect(screen.getByRole('heading', { name: 'Yesterday' })).toBeTruthy();
    });
});

describe('NotificationsPanel cards', () => {
    it('says what happened and where', () => {
        seed(item('reply', { kind: 'reply', parentId: '3', channelId: 'C9', channelName: 'design' }));
        renderPanel();

        const card = screen.getByRole('listitem');
        expect(within(card).getByText('Thread')).toBeTruthy();
        expect(within(card).getByText('# design')).toBeTruthy();
        expect(within(card).getByText('Replied to your message')).toBeTruthy();
    });

    it('quotes the thread a reply answers, when this device has it', () => {
        useMyThreadsStore.setState({
            threads: {
                [myThreadKey('cloud-1', 'C1', '3')]: {
                    cid: 'cloud-1',
                    channelId: 'C1',
                    rootNo: '3',
                    rootPreview: 'the plan for Friday',
                } as never,
            },
        });
        seed(item('reply', { kind: 'reply', parentId: '3' }));
        renderPanel();

        expect(screen.getByText(/the plan for Friday/)).toBeTruthy();
    });

    it('names a reaction with its emoji, over the message it was on', () => {
        seed(item('reaction', { kind: 'reaction', emoji: '👍', content: 'ship it', inDm: true }));
        renderPanel();

        const card = screen.getByRole('listitem');
        expect(within(card).getByText('DM')).toBeTruthy();
        expect(within(card).getByText('Reacted to your message 👍')).toBeTruthy();
        expect(within(card).getByText(/ship it/)).toBeTruthy();
    });
});

describe('NotificationsPanel opening an item', () => {
    it('jumps to the message and marks the item read', () => {
        seed(item('m1', { parentId: '3' }));
        const onSelect = vi.fn();
        renderPanel(onSelect);

        fireEvent.click(screen.getByRole('button', { name: /m1 body/ }));

        expect(onSelect).toHaveBeenCalledWith('C1', 5, 'P1', '3');
        expect(useMentionsStore.getState().items.m1.readAt).toBeDefined();
    });

    it('jumps a reaction to the message reacted to, not to the reaction event', () => {
        seed(item('reaction', { kind: 'reaction', emoji: '👍', chatNo: 9, targetChatNo: 4 }));
        const onSelect = vi.fn();
        renderPanel(onSelect);

        fireEvent.click(screen.getByRole('button', { name: /reaction body/ }));

        expect(onSelect).toHaveBeenCalledWith('C1', 4, 'P1', undefined);
    });

    it('opens the channel without a jump for a reaction stored before it kept its target', () => {
        seed(item('reaction', { kind: 'reaction', emoji: '👍', chatNo: 9 }));
        const onSelect = vi.fn();
        renderPanel(onSelect);

        fireEvent.click(screen.getByRole('button', { name: /reaction body/ }));

        expect(onSelect).toHaveBeenCalledWith('C1', undefined, 'P1', undefined);
    });

    it('under the unread filter, keeps the opened item selected for 3 seconds before it leaves', () => {
        seed(item('m1'), item('m2', { createdAt: NOW - 2 * HOUR }));
        renderPanel();
        fireEvent.click(screen.getByRole('button', { name: 'Unread' }));

        fireEvent.click(screen.getByRole('button', { name: /m1 body/ }));
        expect(listed()).toHaveLength(2);
        expect(screen.getByRole('button', { name: /m1 body/ }).getAttribute('aria-current')).toBe('true');

        act(() => vi.advanceTimersByTime(2999));
        expect(listed()).toHaveLength(2);
        act(() => vi.advanceTimersByTime(1));
        expect(listed()).toEqual([expect.stringContaining('m2 body')]);
    });

    it('drops the wait when it unmounts, so nothing fires after', () => {
        seed(item('m1'));
        const { unmount } = renderPanel();
        fireEvent.click(screen.getByRole('button', { name: 'Unread' }));
        const wait = lingerTimer();
        fireEvent.click(screen.getByRole('button', { name: /m1 body/ }));

        unmount();

        expect(wait.cleared()).toBe(true);
    });

    it('drops the kept item at once when the tab changes', () => {
        seed(item('m1'), item('dm', { kind: 'dm', createdAt: NOW - 2 * HOUR }));
        renderPanel();
        fireEvent.click(screen.getByRole('button', { name: 'Unread' }));
        const wait = lingerTimer();
        fireEvent.click(screen.getByRole('button', { name: /m1 body/ }));

        fireEvent.mouseDown(screen.getByRole('tab', { name: /Channels/ }), { button: 0 });

        expect(listed()).toEqual([]);
        expect(wait.cleared()).toBe(true);
    });
});

describe('NotificationsPanel place scope', () => {
    it("lists only the active place's items, not another place's", () => {
        seed(item('here'), item('away', { placeId: 'P2', channelName: 'roadmap' }));
        renderPanel();

        expect(listed()).toEqual([expect.stringContaining('here body')]);
    });

    it("leaves another place's unread out of the tab badges", () => {
        seed(item('here', { kind: 'direct' }), item('away', { kind: 'direct', placeId: 'P2' }));
        renderPanel();

        expect(screen.getByRole('tab', { name: /^All\s*, 1 unread$/ })).toBeTruthy();
    });

    it('keeps an item with no place, since it cannot say where in its cloud it was', () => {
        seed(item('placeless', { placeId: undefined }));
        renderPanel();

        expect(listed()).toEqual([expect.stringContaining('placeless body')]);
    });

    it("lists only the active cloud's items, not another cloud's place of the same id", () => {
        seed(
            item('here'),
            item('other-cloud', { cloudId: 'cloud-2' }),
            item('other-placeless', { cloudId: 'cloud-2', placeId: undefined })
        );
        renderPanel();

        expect(listed()).toEqual([expect.stringContaining('here body')]);
    });

    it('says there is nothing new when only another place has items', () => {
        seed(item('away', { placeId: 'P2' }));
        renderPanel();

        expect(screen.getByText('No new notifications')).toBeTruthy();
    });

    it("names a scoped item outside the UI place by the name kept with it, not that place's same-id channel", () => {
        seed(item('away', { placeId: 'P2', channelName: 'roadmap' }));
        renderPanel(vi.fn(), { currentPlaceId: 'default', placeScope: new Set(['P1', 'P2']) });

        const card = screen.getByRole('button', { name: /away body/ });
        expect(card.textContent).toContain('roadmap');
        expect(card.textContent).not.toContain('general');
    });
});

describe('NotificationsPanel empty', () => {
    it('says there is nothing new, with the filters out of reach', () => {
        renderPanel();

        expect(screen.getByText('No new notifications')).toBeTruthy();
        expect((screen.getByRole('button', { name: 'Unread' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('says the threads are still being read in while the first scan runs', () => {
        useNotificationsPanelStore.setState({ scanningCid: 'cloud-1', tab: 'thread' });
        renderPanel();

        expect(screen.getByText(/Looking for threads/)).toBeTruthy();
    });
});
