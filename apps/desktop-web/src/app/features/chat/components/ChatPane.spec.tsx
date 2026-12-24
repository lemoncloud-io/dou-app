import { beforeEach, describe, expect, it, vi } from 'vitest';

import { render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

import type { DomainChannel } from '@chatic/runtime-react';
import { TooltipProvider } from '@chatic/design-system-primitives';

import type * as SharedModule from '../../../shared';

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        session: {
            useSessionIdentity: () => ({ userId: 'me' }),
            useSessionSelection: () => ({ selectedCloudId: 'cloud-a', selectedSiteId: 'site-a' }),
        },
    })
);
vi.mock('../../../shared', async () => ({
    ...(await vi.importActual<typeof SharedModule>('../../../shared')),
    useChats: () => ({ messages: [], isLoading: false, loadOlder: vi.fn(), hasMore: false, isLoadingOlder: false }),
    useAuthorNames: () => new Map(),
    useChannelLabels: () => (channel: { name?: string }) => channel.name ?? '',
    useReadReceipts: () => undefined,
    useChannelReadCounts: () => ({ readCountOf: () => null, cursors: [] }),
}));
vi.mock('../../channels', () => ({
    isChannelOwner: () => false,
    useChannelActions: () => ({}),
    useChannelSettingsStore: (select: (s: { open: () => void }) => unknown) => select({ open: vi.fn() }),
}));
vi.mock('../../search', () => ({
    useSearchDialogStore: (select: (s: { open: () => void }) => unknown) => select({ open: vi.fn() }),
}));
const composerSend = vi.fn();
const useComposerSend = vi.fn((_target: unknown) => ({ send: composerSend }));
const clearTray = vi.fn();
let replyRule: { readNo: number; seenByRoot?: ReadonlyMap<string, number>; isMine: () => boolean } = {
    readNo: 0,
    isMine: () => false,
};
vi.mock('../hooks', () => ({
    useMentionables: () => [],
    useMessageViewer: () => ({ uid: 'me', name: 'Me', cloudUid: 'me-cloud' }),
    useImageAttachments: () => ({
        attachments: [],
        addFiles: vi.fn(),
        remove: vi.fn(),
        clear: clearTray,
    }),
    useFileDrop: () => ({ isDragging: false, dropHandlers: {} }),
    useComposerSend: (target: unknown) => useComposerSend(target),
    useNewReplyRule: () => replyRule,
}));
vi.mock('./DesktopLayout', () => ({ useShellSidebar: () => ({ isDrawer: false, open: vi.fn() }) }));
vi.mock('./MessageList', () => ({ MessageList: () => null }));
vi.mock('./ChannelHeaderMenu', () => ({ ChannelHeaderMenu: () => null }));
let composerOnSend: ((content: string, files: File[], mention?: { userIds?: string[] }) => void) | undefined;
const composerAutoFocus: (boolean | undefined)[] = [];
vi.mock('./Composer', () => ({
    Composer: ({ onSend, autoFocus }: { onSend: typeof composerOnSend & {}; autoFocus?: boolean }) => {
        composerOnSend = onSend;
        composerAutoFocus.push(autoFocus);
        return null;
    },
}));

import '../../../../i18n';
import i18next from 'i18next';
import { useComposerFocusStore } from '../../../shared';
import { useThreadStore } from '../stores';
import { ChatPane } from './ChatPane';

const wrapper = ({ children }: { children: ReactNode }) => <TooltipProvider>{children}</TooltipProvider>;

beforeEach(() => {
    vi.clearAllMocks();
    composerOnSend = undefined;
    composerAutoFocus.length = 0;
    useComposerFocusStore.setState({ removedId: null });
    replyRule = { readNo: 0, isMine: () => false };
    useThreadStore.setState({ openRootId: null, openChannelId: null, openReadNo: 0, readFloor: null });
});

const room = (id: string) => ({ id, name: id, cid: 'cloud-a' }) as DomainChannel;

describe('ChatPane', () => {
    it("sends the composer's text and pictures to the channel in its own cloud, and empties the tray", async () => {
        const files = [new File(['a'], 'a.png', { type: 'image/png' })];

        render(<ChatPane channel={{ id: 'C1', name: 'general', cid: 'cloud-a' } as DomainChannel} members={[]} />, {
            wrapper,
        });
        await waitFor(() => expect(composerOnSend).toBeDefined());
        composerOnSend?.('caption', files);

        expect(useComposerSend).toHaveBeenLastCalledWith({ cid: 'cloud-a', channelId: 'C1' });
        expect(composerSend).toHaveBeenCalledWith('caption', files);
        expect(clearTray).toHaveBeenCalled();
    });

    it("passes the composer's picked mention on to the send", async () => {
        render(<ChatPane channel={room('C1')} members={[]} />, { wrapper });
        await waitFor(() => expect(composerOnSend).toBeDefined());
        composerOnSend?.('@Ada hi', [], { userIds: ['u-ada'] });

        expect(composerSend).toHaveBeenCalledWith('@Ada hi', [], { userIds: ['u-ada'] });
    });

    it('binds no room for pictures while no channel is open', () => {
        render(<ChatPane channel={undefined} members={[]} />, { wrapper });

        expect(useComposerSend).toHaveBeenLastCalledWith({ cid: '', channelId: '' });
    });
});

describe('ChatPane focus after a channel was removed', () => {
    it('does not focus the composer on a plain open', async () => {
        render(<ChatPane channel={room('C2')} members={[]} />, { wrapper });

        await waitFor(() => expect(composerAutoFocus.length).toBeGreaterThan(0));
        expect(composerAutoFocus).not.toContain(true);
    });

    it('waits while the removed room is still the one shown', async () => {
        useComposerFocusStore.getState().request('C1');
        render(<ChatPane channel={room('C1')} members={[]} />, { wrapper });

        await waitFor(() => expect(composerAutoFocus.length).toBeGreaterThan(0));
        expect(composerAutoFocus).not.toContain(true);
        expect(useComposerFocusStore.getState().removedId).toBe('C1');
    });

    it('focuses the composer of the room the pane switches to, once', async () => {
        useComposerFocusStore.getState().request('C1');
        const { rerender } = render(<ChatPane channel={undefined} members={[]} />, { wrapper });
        expect(useComposerFocusStore.getState().removedId).toBe('C1');

        rerender(<ChatPane channel={room('C2')} members={[]} />);
        await waitFor(() => expect(composerAutoFocus).toContain(true));
        expect(useComposerFocusStore.getState().removedId).toBeNull();

        composerAutoFocus.length = 0;
        rerender(<ChatPane channel={room('C3')} members={[]} />);
        await waitFor(() => expect(composerAutoFocus.length).toBeGreaterThan(0));
        expect(composerAutoFocus).not.toContain(true);
    });

    it('focuses the open room when the removed channel was another one', async () => {
        useComposerFocusStore.getState().request('C1');
        render(<ChatPane channel={room('C2')} members={[]} />, { wrapper });

        await waitFor(() => expect(composerAutoFocus).toContain(true));
        expect(useComposerFocusStore.getState().removedId).toBeNull();
    });

    it("focuses the empty state's action when no room is left, and spends the request", () => {
        useComposerFocusStore.getState().request('C1');
        const { rerender } = render(
            <ChatPane channel={undefined} members={[]} emptyState={{ mode: 'create', onAction: vi.fn() }} />,
            { wrapper }
        );

        expect(document.activeElement).toBe(screen.getByRole('button'));
        expect(useComposerFocusStore.getState().removedId).toBeNull();

        rerender(<ChatPane channel={room('C3')} members={[]} />);
        expect(composerAutoFocus).not.toContain(true);
    });

    it("focuses the empty state's title when it has no action to take focus", () => {
        useComposerFocusStore.getState().request('C1');
        render(<ChatPane channel={undefined} members={[]} emptyState={{ mode: 'invited' }} />, { wrapper });

        expect(document.activeElement).toBe(screen.getByText(i18next.t('chat.empty.invited.title')));
        expect(useComposerFocusStore.getState().removedId).toBeNull();
    });
});

describe('ChatPane empty state', () => {
    const pointer = () => screen.queryByText(i18next.t('mobileApp.planAndCloud'), { exact: false });

    it('says where to make a cloud beside the invite on Home', () => {
        render(<ChatPane channel={undefined} members={[]} emptyState={{ mode: 'join', onAction: vi.fn() }} />, {
            wrapper,
        });
        expect(screen.getByRole('button', { name: i18next.t('chat.empty.join.action') })).toBeTruthy();
        expect(pointer()).toBeTruthy();
        expect(screen.getByRole('link', { name: 'App Store' })).toBeTruthy();
    });

    it('does not repeat it in a cloud with no channels, where the answer is to make one', () => {
        render(<ChatPane channel={undefined} members={[]} emptyState={{ mode: 'create', onAction: vi.fn() }} />, {
            wrapper,
        });
        expect(pointer()).toBeNull();
    });

    it('waits for an invite, with nothing to press, for a reader who cannot make a channel', () => {
        render(<ChatPane channel={undefined} members={[]} emptyState={{ mode: 'invited' }} />, { wrapper });

        expect(screen.getByText('Channels you are invited to will appear here.')).toBeTruthy();
        expect(screen.queryByRole('button')).toBeNull();
    });
});
describe('ChatPane thread read floor', () => {
    it('hands a thread the floor its footer counted new replies from', () => {
        replyRule = { readNo: 5, seenByRoot: new Map([['10', 8]]), isMine: () => false };
        render(<ChatPane channel={room('C1')} members={[]} />, { wrapper });

        useThreadStore.getState().open('10', 'C1');
        expect(useThreadStore.getState().openReadNo).toBe(8);
        useThreadStore.getState().open('11', 'C1');
        expect(useThreadStore.getState().openReadNo).toBe(5);
    });

    it('finds the floor of a thread opened by its parent id, as notifications and search open it', () => {
        replyRule = { readNo: 5, seenByRoot: new Map([['10', 8]]), isMine: () => false };
        render(<ChatPane channel={room('C1')} members={[]} />, { wrapper });

        useThreadStore.getState().open('C1:10', 'C1');
        expect(useThreadStore.getState().openReadNo).toBe(8);
    });

    it('hands the floor of the channel the pane switched to', () => {
        replyRule = { readNo: 5, isMine: () => false };
        const { rerender } = render(<ChatPane channel={room('C1')} members={[]} />, { wrapper });
        replyRule = { readNo: 7, isMine: () => false };
        rerender(<ChatPane channel={room('C2')} members={[]} />);

        useThreadStore.getState().open('10', 'C1');
        expect(useThreadStore.getState().openReadNo).toBe(0);
        useThreadStore.getState().open('10', 'C2');
        expect(useThreadStore.getState().openReadNo).toBe(7);
    });

    it('hands no floor while the channel has no read position, as its footers count nothing', () => {
        replyRule = { readNo: 0, seenByRoot: new Map([['10', 8]]), isMine: () => false };
        render(<ChatPane channel={room('C1')} members={[]} />, { wrapper });

        useThreadStore.getState().open('10', 'C1');
        expect(useThreadStore.getState().openReadNo).toBe(0);
    });

    it('hands no floor to a thread of another channel, nor once the pane is gone', () => {
        replyRule = { readNo: 5, isMine: () => false };
        const { unmount } = render(<ChatPane channel={room('C1')} members={[]} />, { wrapper });

        useThreadStore.getState().open('10', 'C2');
        expect(useThreadStore.getState().openReadNo).toBe(0);
        unmount();
        useThreadStore.getState().open('10', 'C1');
        expect(useThreadStore.getState().openReadNo).toBe(0);
    });
});
