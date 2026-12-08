import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { render, screen, within } from '@testing-library/react';

import type { DomainChannel, DomainChat } from '@chatic/runtime-react';
import { TooltipProvider } from '@chatic/design-system-primitives';

import type { useThreadRoot as UseThreadRoot } from '../hooks/useThreadRoot';
import type { MemberReadCursor, ReadCount } from '../../../shared';

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        data: {
            useRuntimeRepositories: () => ({
                chat: { updateChat: vi.fn(), deleteChat: vi.fn(), setReaction: vi.fn(), getChat: vi.fn() },
            }),
        },
        session: {
            getActiveServerContext: () => ({ kind: 'cloud', siteId: 'S1' }),
            useGlobalSession: () => ({ activeServer: { siteId: 'S1' } }),
            useSessionSelection: () => ({ selectedSiteId: 'S1' }),
        },
    })
);

let messages: DomainChat[] = [];
vi.mock('../../../shared/hooks/useChats', () => ({
    useChats: () => ({ messages, isLoading: false, loadOlder: vi.fn(), hasMore: false, isLoadingOlder: false }),
}));
vi.mock('../../../shared/hooks/useAuthorNames', () => ({ useAuthorNames: () => new Map() }));
vi.mock('../../../shared/hooks/usePanelWidth', () => ({
    usePanelWidth: () => ({ width: 384, minWidth: 280, maxWidth: 640, panelRef: { current: null } }),
}));
vi.mock('../hooks', async () => ({
    useThreadRoot: (await vi.importActual<{ useThreadRoot: typeof UseThreadRoot }>('../hooks/useThreadRoot'))
        .useThreadRoot,
    useMentionables: () => [],
    useMessageViewer: () => ({ uid: 'me', name: 'Me', cloudUid: 'me-cloud' }),
    useMessageActions: () => ({ editMessage: vi.fn(), deleteMessage: vi.fn(), failedId: null }),
    useReactions: () => ({ toggleReaction: vi.fn(), failedId: null }),
    useImageAttachments: () => ({ attachments: [], addFiles: vi.fn(), remove: vi.fn(), clear: vi.fn() }),
    useFileDrop: () => ({ isDragging: false, dropHandlers: {} }),
    useChatImages: () => [],
    useImageAddressRefresh: () => vi.fn(),
    useFreshAddress: () => vi.fn(),
    useRunWithFreshAddress: () => vi.fn(),
    useComposerSend: () => ({ send: vi.fn() }),
}));
vi.mock('./Composer', () => ({ Composer: () => null }));

const readCounts = vi.hoisted(() => ({
    cursors: [] as { userId: string; cursor: number }[],
    byChatNo: new Map<number, ReadCount>(),
    channelsAsked: [] as unknown[],
}));
vi.mock('../../../shared/hooks/useChannelReadCounts', () => ({
    useChannelReadCounts: (channel: unknown) => {
        readCounts.channelsAsked.push(channel);
        return {
            readCountOf: (chatNo: number): ReadCount | null => readCounts.byChatNo.get(chatNo) ?? null,
            cursors: readCounts.cursors,
        };
    },
}));

import '../../../../i18n';

import { useThreadStore } from '../stores';
import { ThreadPanel } from './ThreadPanel';

Element.prototype.scrollIntoView = vi.fn();

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>
        <TooltipProvider>{children}</TooltipProvider>
    </QueryClientProvider>
);

const CHANNEL = { id: 'C1', name: 'general' } as DomainChannel;

const chat = (chatNo: number, extra: Partial<DomainChat>): DomainChat =>
    ({
        id: `C1:${chatNo}`,
        channelId: 'C1',
        chatNo,
        ownerId: 'ada',
        createdAt: 1_700_000_000_000 + chatNo,
        ...extra,
    }) as DomainChat;

const at = (userId: string, cursor: number): MemberReadCursor => ({ userId, cursor });

const THREAD: DomainChat[] = [
    chat(10, { content: 'root' }),
    chat(11, { content: 'first reply', ownerId: 'bob', parentId: 'C1:10' }),
    chat(12, { content: 'second reply', ownerId: 'ada', parentId: 'C1:10' }),
];

const EVERYONE_COUNTED = new Map<number, ReadCount>([
    [10, { readIds: ['m0'], unreadIds: ['m1', 'm2'] }],
    [11, { readIds: ['m1'], unreadIds: ['m2'] }],
    [12, { readIds: ['m2'], unreadIds: [] }],
]);

const rowOf = (text: string): HTMLElement => {
    const row = screen.getByText(text).closest<HTMLElement>('[data-chat-no]');
    if (!row) throw new Error(`no row holds "${text}"`);
    return row;
};
const markerIn = (text: string) => within(rowOf(text)).queryByRole('button', { name: /Seen/ });
const isAbove = (upper: HTMLElement, lower: HTMLElement) =>
    (upper.compareDocumentPosition(lower) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

const openThread = (readNo: number) =>
    useThreadStore.setState({ openRootId: '10', openChannelId: 'C1', openReadNo: readNo });
const renderPanel = () => render(<ThreadPanel channel={CHANNEL} rootId="10" members={[]} />, { wrapper });

describe('ThreadPanel read positions', () => {
    beforeEach(() => {
        messages = THREAD;
        readCounts.cursors = [];
        readCounts.byChatNo = EVERYONE_COUNTED;
        readCounts.channelsAsked.length = 0;
        useThreadStore.setState({ openRootId: null, openChannelId: null, openReadNo: 0 });
    });

    it('puts each member’s face on the message they stopped at', () => {
        readCounts.cursors = [at('m0', 10), at('m1', 11), at('m2', 90)];
        renderPanel();

        expect(markerIn('root')).not.toBeNull();
        expect(markerIn('first reply')).not.toBeNull();
        expect(markerIn('second reply')).not.toBeNull();
    });

    it('leaves a message nobody stopped at without a marker', () => {
        readCounts.cursors = [at('m0', 90), at('m1', 90)];
        renderPanel();

        expect(markerIn('root')).toBeNull();
        expect(markerIn('first reply')).toBeNull();
        expect(markerIn('second reply')).not.toBeNull();
    });

    it('draws faces only and keeps the counts as the marker’s name', () => {
        readCounts.cursors = [at('m0', 10)];
        renderPanel();

        const marker = markerIn('root');
        expect(marker?.getAttribute('aria-label')).toBe('Seen 1 · Not seen 2');
        expect(marker?.textContent).not.toContain('Seen');
    });

    it('marks where I stopped reading with the new messages divider', () => {
        openThread(11);
        renderPanel();

        const divider = screen.getByText('New messages');
        expect(isAbove(rowOf('first reply'), divider)).toBe(true);
        expect(isAbove(divider, rowOf('second reply'))).toBe(true);
    });

    it('draws no divider when I have read past every reply', () => {
        openThread(12);
        renderPanel();

        expect(screen.queryByText('New messages')).toBeNull();
    });

    it('draws no divider when the thread opened with no read position', () => {
        openThread(0);
        renderPanel();

        expect(screen.queryByText('New messages')).toBeNull();
    });

    it('never puts the divider above the root, whose replies are what the footer counted', () => {
        openThread(9);
        renderPanel();

        const divider = screen.getByText('New messages');
        expect(isAbove(rowOf('root'), divider)).toBe(true);
        expect(isAbove(divider, rowOf('first reply'))).toBe(true);
    });

    it('asks for the read counts of the channel the thread belongs to', () => {
        renderPanel();

        expect(readCounts.channelsAsked).toContain(CHANNEL);
    });
});
