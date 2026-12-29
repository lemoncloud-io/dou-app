import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { toast } from '@chatic/design-system-primitives/components/ui/use-toast';

import type { ClientChatView, DomainChannel } from '../types';

let mockChannel: Partial<DomainChannel> | null = null;
let mockMessages: Partial<ClientChatView>[] = [];
let mockMyJoin: Record<string, unknown> | null = null;
let mockNavigationType = 'PUSH';
let mockPendingRestore = false;
const mockScrollToBottom = jest.fn();
const mockLandAtBottom = jest.fn();
let mockSelectedCloudId = 'cloud-a';
let mockChannelId = 'ch1';
let mockIsRefused = false;
let mockEvictionLanding = false;
let mockActiveMemberIds: string[] = [];
let mockMembers: { id: string; name?: string }[] = [];
const mockSendMessage = jest.fn();
const mockRetryMessage = jest.fn();
const mockDeleteMessage = jest.fn();
const mockUseJoinPositions = jest.fn();
let mockGaps: { olderNo: number; newerNo: number; missing: number }[] = [];
const mockFillGap = jest.fn();
let mockChatLoading = false;
let mockLoadFailed = false;
const mockRetryLoad = jest.fn();
const mockUidInCloud: Record<string, string> = { 'cloud-a': 'uid-a', 'cloud-b': 'uid-b' };

let mockSearch = '';
const mockSetSearchParams = jest.fn();

let mockInputLocked = false;
let mockEditComposer: Record<string, unknown> | undefined;
let mockChatScrollArgs: Record<string, unknown> = {};
const mockSetInputLocked = jest.fn();

const mockUseStartDm = () => ({ startDm: jest.fn(), isStarting: false, isAvailable: false });

jest.mock('react-router-dom', () => ({
    useParams: () => ({ channelId: mockChannelId }),
    useSearchParams: () => [new URLSearchParams(mockSearch), mockSetSearchParams],
    useLocation: () => ({ state: null }),
    useNavigationType: () => mockNavigationType,
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/logger', () => ({
    logger: { error: jest.fn(), info: jest.fn() },
}));
jest.mock('@chatic/bridge-client', () => ({
    isNative: () => false,
    liveShellValue: () => undefined,
}));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => jest.fn(),
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            useSessionIdentity: () => ({ userId: 'uid-a' }),
            useUidInCloud: (cid: string) => mockUidInCloud[cid] ?? null,
            useRuntimeProfile: () => ({ isGuest: false, isCloudActive: true }),
            useSessionSelection: () => ({ selectedCloudId: mockSelectedCloudId, selectedSiteId: 'S:active' }),
        },
        connection: {
            useRuntimeSocketState: () => ({ isVerified: true }),
        },
        data: {
            getCloudRepositories: () => ({
                join: { readChat: () => Promise.resolve({ delivered: Promise.resolve() }) },
            }),
        },
    })
);
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ toast: jest.fn() }));
jest.mock('@chatic/design-system-components-mobile', () => ({
    IconButton: jest.requireActual('@chatic/design-system-components-mobile').IconButton,
    AvatarGroup: () => null,
    ComposerLockButton: ({ onClick, label }: any) => <button aria-label={label} onClick={onClick} />,
    DefaultAvatar: () => null,
    ImageAvatar: () => null,
    MessageInput: ({ onSend, value, onChange, inputRef, sendReady, disabled, placeholder, leadingSlot }: any) => (
        <>
            {leadingSlot}
            <textarea
                data-testid="composer-input"
                ref={inputRef}
                value={value}
                disabled={disabled}
                placeholder={placeholder}
                onChange={e => onChange(e.target.value)}
            />
            <button data-testid="send" data-send-ready={String(!!sendReady)} onClick={() => onSend('hello')} />
            <button data-testid="send-typed" onClick={() => onSend(value)} />
        </>
    ),
}));
jest.mock('../components/RichMessageInput', () => ({
    RichMessageInput: (props: any) => jest.requireMock('@chatic/design-system-components-mobile').MessageInput(props),
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    ChatRoomHeader: () => null,
}));
jest.mock('@chatic/design-system-chat-mobile', () => ({
    DateDivider: () => null,
    FloatingDateChip: () => null,
    JumpPill: function MockJumpPill({
        label,
        onClick,
        variant,
        shown = true,
    }: {
        label: string;
        onClick: () => void;
        variant: string;
        shown?: boolean;
    }) {
        const React = require('react');
        const [mountId] = React.useState(() => ++mockPillMounts.count);
        const everShown = React.useRef(false);
        if (shown) everShown.current = true;
        if (!everShown.current) return null;
        return shown ? (
            <button data-testid="jump-pill" data-variant={variant} data-mount={mountId} onClick={onClick}>
                {label}
            </button>
        ) : (
            <span data-testid="jump-pill-leaving" data-variant={variant} />
        );
    },
    SystemNotice: () => null,
    UnreadDivider: ({ label }: any) => <div role="separator" aria-label={label} />,
}));
jest.mock('../../../bridge', () => ({ appBridge: {} }));
jest.mock('../../../runtime/logging/pushEntryRegistry', () => ({ pushEntryRegistry: { consume: () => null } }));
const mockEnterStack = jest.fn();
jest.mock('../../../navigation', () => ({
    useStackNavigate: () => mockEnterStack,
    useScreenBack: () => jest.fn(),
    isEvictionLanding: () => mockEvictionLanding,
}));
const mockFollowFooter = jest.fn();
jest.mock('../../../ui/hooks/useChromeInsets', () => ({
    useChromeInsets: () => ({
        headerRef: { current: null },
        footerRef: { current: null },
        headerHeight: 0,
        footerHeight: 0,
        followFooter: mockFollowFooter,
    }),
}));
jest.mock('../stores/useRecentEmojiStore', () => ({ useRecentEmojiStore: () => jest.fn() }));
jest.mock('../components/ChannelMessageRow', () => ({
    MemoChannelMessageRow: ({ message, showTimeAndStatus, onRetry, onDelete, onLongPress }: any) => (
        <div data-testid={`row-${message.id}`} data-status={String(showTimeAndStatus)}>
            <button data-testid={`retry-${message.id}`} onClick={onRetry} />
            <button data-testid={`delete-${message.id}`} onClick={onDelete} />
            <button data-testid={`press-${message.id}`} onClick={onLongPress} />
        </div>
    ),
}));
jest.mock('../components/ConfirmDialog', () => ({ ConfirmDialog: () => null }));
const mockStackInMounts: boolean[] = [];
jest.mock('../hooks/useStackIn', () => ({
    useStackIn: (_rowRef: unknown, _contentRef: unknown, enabled: boolean) => {
        require('react').useEffect(() => {
            mockStackInMounts.push(enabled);
        }, []);
    },
}));
jest.mock('../components/DmInviteFooter', () => ({ DmInviteFooter: () => null }));
jest.mock('../components/EmojiPickerSheet', () => ({ EmojiPickerSheet: () => null }));
jest.mock('../components/MessageDetailDialog', () => ({ MessageDetailDialog: () => null }));
jest.mock('../components/MessageContextMenu', () => ({
    ...jest.requireActual('../components/MessageContextMenu'),
    MessageContextMenu: ({ open, hasText }: any) =>
        open ? <div data-testid="action-sheet" data-has-text={String(hasText)} /> : null,
}));
jest.mock('../../share/components/MessageShareSheet', () => ({ MessageShareSheet: () => null }));
jest.mock('../components/ReactionDetailSheet', () => ({ ReactionDetailSheet: () => null }));
jest.mock('../components/RoomIntro', () => ({ RoomIntro: () => null }));
jest.mock('../components/RoomSkeleton', () => ({ RoomSkeleton: () => null }));
const mockSendImagesInputs: { cid: string; channelId: string }[] = [];
const mockImageRetry = jest.fn();
let mockImageCanRetry = true;
jest.mock('../hooks/useSendImages', () => ({
    useSendImages: (input: { cid: string; channelId: string }) => {
        mockSendImagesInputs.push(input);
        return {
            sendImages: jest.fn(),
            retry: (id: string) => mockImageRetry(id),
            canRetry: () => mockImageCanRetry,
            discard: jest.fn(),
        };
    },
}));
let mockAttachReady = false;
let mockPanelOpen = false;
let mockAttachStrip = false;
const mockSendPicked = jest.fn();
const mockClosePanel = jest.fn();
const mockDropFiles = jest.fn();
interface MockAttachInput {
    onUnsentText?: (text: string) => void;
    composerRef?: { current: HTMLElement | null };
    onComposerSlide?: (sliding: boolean) => void;
    disabled?: boolean;
    onVoice?: () => void;
}
let mockAttachInput: MockAttachInput = {};
let mockVoiceCanRecord = true;
const mockVoiceOpen = jest.fn();
let mockVoiceInput: { disabled?: boolean; scope?: string } | undefined;
jest.mock('../hooks/useVoiceMessage', () => ({
    useVoiceMessage: (input: { disabled?: boolean; scope?: string }) => {
        mockVoiceInput = input;
        return {
            canRecord: mockVoiceCanRecord,
            open: mockVoiceOpen,
            sheet: <div data-testid="voice-sheet" />,
        };
    },
}));
jest.mock('../components/ChatImageAttach', () => ({
    useChatImageAttach: (input: MockAttachInput) => {
        mockAttachInput = input;
        return {
            button: null,
            strip: mockAttachStrip ? <div data-testid="attach-strip" /> : null,
            overlays: null,
            panelOpen: mockPanelOpen,
            sendReady: mockAttachReady,
            sendPicked: mockSendPicked,
            closePanel: mockClosePanel,
            dropFiles: mockDropFiles,
        };
    },
}));
jest.mock('../lib', () => ({
    ...jest.requireActual('../lib/channelStereoPolicy'),
    resolveChannelAvatar: () => ({ src: undefined }),
}));
const mockPillMounts = { count: 0 };
let mockJumpPill: { variant: 'mention' | 'latest'; count: number; onClick: () => void } | null = null;
let mockSearchForcedOpen = false;
jest.mock('../components/RoomSearchHeader', () => ({ RoomSearchHeader: () => null }));
jest.mock('../components/RoomSearchNavBar', () => ({ RoomSearchNavBar: () => null }));
jest.mock('../components/RoomSearchResultsSheet', () => ({ RoomSearchResultsSheet: () => null }));
jest.mock('../hooks/useRoomSearch', () => {
    const actual = jest.requireActual('../hooks/useRoomSearch');
    return {
        ...actual,
        useRoomSearch: (...args: Parameters<typeof actual.useRoomSearch>) => {
            const search = actual.useRoomSearch(...args);
            return mockSearchForcedOpen ? { ...search, isOpen: true } : search;
        },
    };
});
jest.mock('../hooks', () => ({
    useStartDm: () => mockUseStartDm(),
    useRoomOpenTrace: () => undefined,
    useRoomSyncTrace: () => undefined,
    useChannel: () => ({
        channel: mockChannel,
        isLoading: false,
        isError: false,
        isForbidden: false,
        isRefused: mockIsRefused,
    }),
    useChannelJoins: () => ({
        joins: [],
        myJoin: mockMyJoin,
        activeMemberIds: mockActiveMemberIds,
        cursorByUser: new Map(),
    }),
    useChannelMembers: () => ({ members: mockMembers }),
    useChannelProfiles: () => ({ profileMap: new Map() }),
    useChannelTitle: () => 'room',
    useChatInputLock: () => ({ isAvailable: true, isLocked: mockInputLocked, setLocked: mockSetInputLocked }),
    useChatMutations: () => ({
        sendMessage: mockSendMessage,
        retryMessage: mockRetryMessage,
        deleteMessage: mockDeleteMessage,
    }),
    useMessageEditing: () => ({
        isEditing: !!mockEditComposer,
        composer: mockEditComposer,
        isEditTarget: () => false,
        deleteTarget: null,
        discardOpen: false,
        cancelDelete: jest.fn(),
        confirmDelete: jest.fn(),
        setDiscardOpen: jest.fn(),
        closeEdit: jest.fn(),
        isDeleting: false,
    }),
    useChats: () => ({
        messages: mockMessages,
        rawChats: [],
        isLoading: mockChatLoading,
        isEmpty: !mockLoadFailed && mockMessages.length === 0,
        loadFailed: mockLoadFailed,
        retryLoad: mockRetryLoad,
        isLoadingMore: false,
        hasMore: false,
        loadMore: jest.fn(),
        loadUntil: jest.fn(),
        canLoadMore: true,
        gaps: mockGaps,
        gapStatus: new Map(),
        fillGap: mockFillGap,
        revalidateAround: jest.fn(),
    }),
    useRoomJumpPills: () => ({ pill: mockJumpPill, checkInView: jest.fn() }),
    useChatScroll: (args: Record<string, unknown>) => {
        mockChatScrollArgs = args;
        return {
            containerRef: { current: null },
            handleScroll: jest.fn(),
            scrollToBottom: mockScrollToBottom,
            landAtBottom: mockLandAtBottom,
            hasPendingRestore: () => mockPendingRestore,
        };
    },
    useDmInviteState: () => ({ state: { kind: 'present' }, countdown: null, resolveReinvitePrefill: jest.fn() }),
    useDmPeer: () => null,
    useJoinPositions: (...args: unknown[]) => {
        mockUseJoinPositions(...args);
        return { getReadCount: () => ({ readCount: 0, unreadCount: 0 }), isReady: false };
    },
    useMessageJump: () => undefined,
    useReactions: () => ({ toggleReaction: jest.fn(), failedId: null }),
    useReadMarker: () => ({ markSent: jest.fn() }),
}));

import { COMPOSER_PADDING_BOTTOM } from '../hooks/useAttachPanelSlot';
import { useMessageJumpStore } from '../../../stores/useMessageJumpStore';
import { useComposerDraftStore } from '../stores/useComposerDraftStore';
import { ChannelRoomPage } from './ChannelRoomPage';

const lastJoinPositionsArgs = (): unknown[] => mockUseJoinPositions.mock.calls.at(-1) ?? [];

const failedRow = (over: Partial<ClientChatView> = {}): Partial<ClientChatView> => ({
    id: 'tmp-1',
    cid: 'cloud-b',
    channelId: 'ch1',
    content: 'hi',
    isFailed: true,
    isOwner: true,
    isSystem: false,
    ownerId: 'uid-b',
    ownerName: 'me',
    timestamp: new Date(1),
    ...over,
});

beforeEach(() => {
    mockVoiceCanRecord = true;
    mockIsRefused = false;
    mockEvictionLanding = false;
    mockChannel = { id: 'ch1', cid: 'cloud-b', stereo: 'private', memberIds: ['peer'] };
    mockMessages = [];
    mockMyJoin = null;
    mockNavigationType = 'PUSH';
    mockPendingRestore = false;
    mockScrollToBottom.mockReset();
    mockLandAtBottom.mockReset();
    useMessageJumpStore.setState({ target: null });
    mockGaps = [];
    mockFillGap.mockReset();
    mockSelectedCloudId = 'cloud-a';
    mockChannelId = 'ch1';
    mockEnterStack.mockReset();
    mockActiveMemberIds = [];
    mockMembers = [];
    useComposerDraftStore.setState({ texts: {}, held: {} });
    mockSendMessage.mockReset().mockResolvedValue({ chatNo: 3 });
    mockRetryMessage.mockReset().mockResolvedValue({ chatNo: 4 });
    mockDeleteMessage.mockReset().mockResolvedValue(undefined);
    mockUseJoinPositions.mockReset();
    mockStackInMounts.length = 0;
    mockInputLocked = false;
    mockEditComposer = undefined;
    mockAttachStrip = false;
    mockSetInputLocked.mockReset();
    mockAttachReady = false;
    mockDropFiles.mockReset();
    (toast as jest.Mock).mockClear();
    mockJumpPill = null;
    mockSearchForcedOpen = false;
    mockLoadFailed = false;
    mockRetryLoad.mockReset();
});

describe('ChannelRoomPage — a room whose first page is on its way', () => {
    afterEach(() => {
        mockChatLoading = false;
    });

    it('announces one loading status in place of the empty-room intro, and drops it once loaded', () => {
        mockChatLoading = true;
        const { rerender } = render(<ChannelRoomPage />);
        expect(screen.getAllByRole('status', { name: 'chat.room.gap.loading' })).toHaveLength(1);

        mockChatLoading = false;
        rerender(<ChannelRoomPage />);
        expect(screen.queryByRole('status', { name: 'chat.room.gap.loading' })).not.toBeInTheDocument();
    });
});

describe('ChannelRoomPage — a room whose first page did not load', () => {
    it('offers a retry instead of the empty-room intro, and hands the tap to the feed', () => {
        mockLoadFailed = true;
        render(<ChannelRoomPage />);

        const retry = screen.getByRole('button', { name: 'chat.room.loadFailed' });
        fireEvent.click(retry);

        expect(mockRetryLoad).toHaveBeenCalledTimes(1);
    });

    it('offers no sign-in card in the room, which home offers instead', () => {
        render(<ChannelRoomPage />);

        expect(screen.queryByText('guestCloud.card.title')).not.toBeInTheDocument();
    });

    it('shows the empty-room intro, not the retry, for a room that loaded empty', () => {
        render(<ChannelRoomPage />);

        expect(screen.queryByRole('button', { name: 'chat.room.loadFailed' })).not.toBeInTheDocument();
    });
});

describe('ChannelRoomPage — jump pills', () => {
    it('draws no pill when there is nothing to jump to', () => {
        render(<ChannelRoomPage />);

        expect(screen.queryByTestId('jump-pill')).not.toBeInTheDocument();
    });

    it('draws the pill the room asks for, labelled with its count, and runs it on a tap', () => {
        const onClick = jest.fn();
        mockJumpPill = { variant: 'mention', count: 2, onClick };
        render(<ChannelRoomPage />);

        const pill = screen.getByTestId('jump-pill');
        expect(pill).toHaveTextContent('chat.jump.mentions');
        fireEvent.click(pill);
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('keeps the pill mounted, hidden, under the variant it last showed, so its exit can play', () => {
        mockJumpPill = { variant: 'mention', count: 2, onClick: jest.fn() };
        const { rerender } = render(<ChannelRoomPage />);
        expect(screen.getByTestId('jump-pill')).toBeInTheDocument();

        mockJumpPill = null;
        rerender(<ChannelRoomPage />);

        expect(screen.queryByTestId('jump-pill')).not.toBeInTheDocument();
        expect(screen.getByTestId('jump-pill-leaving')).toHaveAttribute('data-variant', 'mention');
    });

    it('hides the pill while room search is open', () => {
        mockJumpPill = { variant: 'latest', count: 3, onClick: jest.fn() };
        const { rerender } = render(<ChannelRoomPage />);
        expect(screen.getByTestId('jump-pill')).toBeInTheDocument();

        mockSearchForcedOpen = true;
        rerender(<ChannelRoomPage />);

        expect(screen.queryByTestId('jump-pill')).not.toBeInTheDocument();
        expect(screen.getByTestId('jump-pill-leaving')).toHaveAttribute('data-variant', 'latest');
    });

    it("drops the previous room's pill without an exit when the page moves to another room", () => {
        mockJumpPill = { variant: 'mention', count: 2, onClick: jest.fn() };
        const { rerender } = render(<ChannelRoomPage />);
        expect(screen.getByTestId('jump-pill')).toBeInTheDocument();

        mockChannelId = 'ch2';
        mockJumpPill = null;
        rerender(<ChannelRoomPage />);

        expect(screen.queryByTestId('jump-pill')).not.toBeInTheDocument();
        expect(screen.queryByTestId('jump-pill-leaving')).not.toBeInTheDocument();
    });

    it('remounts the pill when it switches between mentions and latest, so the new one enters', () => {
        mockJumpPill = { variant: 'mention', count: 2, onClick: jest.fn() };
        const { rerender } = render(<ChannelRoomPage />);
        const first = screen.getByTestId('jump-pill').getAttribute('data-mount');

        mockJumpPill = { variant: 'latest', count: 3, onClick: jest.fn() };
        rerender(<ChannelRoomPage />);

        const pill = screen.getByTestId('jump-pill');
        expect(pill).toHaveAttribute('data-variant', 'latest');
        expect(pill.getAttribute('data-mount')).not.toBe(first);
    });
});

describe('ChannelRoomPage — unread on entry', () => {
    const from = (chatNo: number, isOwner = false) =>
        ({
            id: `m${chatNo}`,
            chatNo,
            content: `message ${chatNo}`,
            isOwner,
            isSystem: false,
            timestamp: new Date(2026, 10, 17, 10, chatNo),
            ownerId: isOwner ? 'uid-b' : 'peer',
        }) as Partial<ClientChatView>;

    beforeEach(() => {
        mockChannel = { id: 'ch1', cid: 'cloud-b', stereo: 'private', memberIds: ['peer'], chatNo: 14 };
        mockMessages = [from(10), from(11), from(12, true), from(13), from(14)];
    });

    it('draws the divider above the first unread message and lands there, quietly and unhighlighted', () => {
        mockMyJoin = { id: 'ch1@uid-b', readNo: 12, chatNo: 12 };
        const { container } = render(<ChannelRoomPage />);

        const divider = screen.getByRole('separator', { name: 'chat.room.unreadDivider' });
        expect(container.querySelector('[data-chat-no="13"] + [data-unread-divider]')).toContainElement(divider);
        expect(useMessageJumpStore.getState().target).toMatchObject({
            channelId: 'ch1',
            chatNo: 13,
            highlight: false,
            block: 'start',
            quiet: true,
        });
    });

    it('draws no divider, lands nowhere and opens at the newest message when everything was read', () => {
        mockMyJoin = { id: 'ch1@uid-b', readNo: 14, chatNo: 14 };
        render(<ChannelRoomPage />);

        expect(screen.queryByRole('separator', { name: 'chat.room.unreadDivider' })).not.toBeInTheDocument();
        expect(useMessageJumpStore.getState().target).toBeNull();
        expect(mockLandAtBottom).toHaveBeenCalled();
    });

    it('lands even with a remembered offset when entered anew, not by a back press', () => {
        mockMyJoin = { id: 'ch1@uid-b', readNo: 12, chatNo: 12 };
        mockPendingRestore = true;
        render(<ChannelRoomPage />);

        expect(useMessageJumpStore.getState().target).toMatchObject({ chatNo: 13, block: 'start' });
    });

    it('keeps the remembered offset on a back press', () => {
        mockMyJoin = { id: 'ch1@uid-b', readNo: 12, chatNo: 12 };
        mockPendingRestore = true;
        mockNavigationType = 'POP';
        render(<ChannelRoomPage />);

        expect(screen.getByRole('separator', { name: 'chat.room.unreadDivider' })).toBeInTheDocument();
        expect(useMessageJumpStore.getState().target).toBeNull();
    });

    it('holds the bottom pin until it has decided where to open', () => {
        mockChannel = { ...mockChannel, memberIds: ['peer', 'uid-b'] };
        render(<ChannelRoomPage />);
        expect(mockChatScrollArgs.suppressAutoScroll).toBe(true);
    });

    it('keeps a jump someone asked for instead of landing on its own', () => {
        mockMyJoin = { id: 'ch1@uid-b', readNo: 12, chatNo: 12 };
        useMessageJumpStore.getState().request('ch1', 11);
        render(<ChannelRoomPage />);

        expect(screen.getByRole('separator', { name: 'chat.room.unreadDivider' })).toBeInTheDocument();
        expect(useMessageJumpStore.getState().target).toMatchObject({ chatNo: 11 });
    });
});

describe('ChannelRoomPage — dropped and pasted files', () => {
    const file = (name: string, type: string) => new File(['x'], name, { type });
    const carrying = (files: File[], types = ['Files']) => ({ dataTransfer: { types, files, dropEffect: 'none' } });

    it('shows the drop hint while files are dragged over the room and hands the drop to the attach panel', () => {
        const pdf = file('report.pdf', 'application/pdf');
        render(<ChannelRoomPage />);
        const room = screen.getByTestId('channel-room');

        fireEvent.dragEnter(room, carrying([]));
        expect(screen.getByTestId('chat-drop-hint')).toHaveTextContent('chat.attach.dropHint');

        fireEvent.drop(room, carrying([pdf]));

        expect(mockDropFiles).toHaveBeenCalledWith([pdf]);
        expect(screen.queryByTestId('chat-drop-hint')).not.toBeInTheDocument();
    });

    it('hides the hint when the drag leaves the room', () => {
        render(<ChannelRoomPage />);
        const room = screen.getByTestId('channel-room');

        fireEvent.dragOver(room, carrying([]));
        fireEvent.dragLeave(room, { relatedTarget: null });

        expect(screen.queryByTestId('chat-drop-hint')).not.toBeInTheDocument();
    });

    it('ignores a drag that carries no files', () => {
        render(<ChannelRoomPage />);
        const room = screen.getByTestId('channel-room');

        fireEvent.dragOver(room, carrying([], ['text/plain']));
        fireEvent.drop(room, carrying([], ['text/plain']));

        expect(screen.queryByTestId('chat-drop-hint')).not.toBeInTheDocument();
        expect(mockDropFiles).not.toHaveBeenCalled();
    });

    it('attaches a pasted screenshot and leaves a text paste to the composer', () => {
        const shot = file('image.png', 'image/png');
        render(<ChannelRoomPage />);
        const input = screen.getByTestId('composer-input');

        const textPasteGoesOn = fireEvent.paste(input, { clipboardData: { files: [], getData: () => 'hello' } });
        expect(textPasteGoesOn).toBe(true);
        expect(mockDropFiles).not.toHaveBeenCalled();

        const filePasteGoesOn = fireEvent.paste(input, { clipboardData: { files: [shot] } });
        expect(filePasteGoesOn).toBe(false);
        expect(mockDropFiles).toHaveBeenCalledWith([shot]);
    });

    it('takes no drop or paste into a locked room', () => {
        mockInputLocked = true;
        render(<ChannelRoomPage />);
        const room = screen.getByTestId('channel-room');

        fireEvent.dragOver(room, carrying([]));
        const dropGoesOn = fireEvent.drop(room, carrying([file('a.png', 'image/png')]));
        expect(dropGoesOn).toBe(false);
        fireEvent.paste(screen.getByTestId('composer-input'), {
            clipboardData: { files: [file('b.png', 'image/png')] },
        });

        expect(screen.queryByTestId('chat-drop-hint')).not.toBeInTheDocument();
        expect(mockDropFiles).not.toHaveBeenCalled();
    });
});

describe('ChannelRoomPage — the input lock', () => {
    it('leaves the composer open while the room is not locked', () => {
        render(<ChannelRoomPage />);

        expect(screen.getByTestId('composer-input')).not.toBeDisabled();
        expect(screen.getByTestId('composer-input')).toHaveAttribute('placeholder', 'chat.room.inputPlaceholder');
        expect(screen.queryByRole('button', { name: 'chat.inputLock.unlock' })).not.toBeInTheDocument();
    });

    it('closes the composer and the attach panel of a locked room, and says why', () => {
        mockInputLocked = true;

        render(<ChannelRoomPage />);

        expect(screen.getByTestId('composer-input')).toBeDisabled();
        expect(screen.getByTestId('composer-input')).toHaveAttribute('placeholder', 'chat.inputLock.placeholder');
        expect(mockAttachInput).toEqual(expect.objectContaining({ disabled: true }));
    });

    it('sends nothing from a locked room, even when the send fires', () => {
        mockInputLocked = true;
        mockAttachReady = true;

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('send'));

        expect(mockSendMessage).not.toHaveBeenCalled();
        expect(mockSendPicked).not.toHaveBeenCalled();
    });

    it("hands the attach panel the voice entry that opens the recording sheet, under the composer's lock", () => {
        const { unmount } = render(<ChannelRoomPage />);
        expect(mockAttachInput.onVoice).toBe(mockVoiceOpen);
        expect(screen.getByTestId('voice-sheet')).toBeInTheDocument();
        expect(mockVoiceInput).toEqual(expect.objectContaining({ disabled: false, scope: 'ch1' }));
        unmount();

        mockInputLocked = true;
        render(<ChannelRoomPage />);

        expect(mockVoiceInput).toEqual(expect.objectContaining({ disabled: true }));
    });

    it('offers no voice entry where the app cannot record', () => {
        mockVoiceCanRecord = false;

        render(<ChannelRoomPage />);

        expect(mockAttachInput.onVoice).toBeUndefined();
    });

    it('lifts the lock from the padlock in the composer', () => {
        mockInputLocked = true;

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByRole('button', { name: 'chat.inputLock.unlock' }));

        expect(mockSetInputLocked).toHaveBeenCalledWith(false);
        expect(toast).toHaveBeenCalledWith({ title: 'chat.inputLock.unlocked' });
    });
});

describe('ChannelRoomPage — editing in the composer', () => {
    const editState = (overrides: Record<string, unknown> = {}) => ({
        targetId: 'm1',
        original: '원래 메시지',
        draft: '고치는 중',
        onDraftChange: jest.fn(),
        isSaving: false,
        hasFailed: false,
        onSave: jest.fn(),
        onCancel: jest.fn(),
        ...overrides,
    });

    it('turns the composer into the editor: the draft in the field and the message quoted above it', () => {
        mockEditComposer = editState();

        render(<ChannelRoomPage />);

        expect(screen.getByTestId('composer-input')).toHaveValue('고치는 중');
        expect(screen.getByTestId('composer-input')).toHaveAttribute('placeholder', 'chat.room.editMessage');
        expect(screen.getByTestId('composer-edit-bar')).toHaveTextContent('원래 메시지');
    });

    it('saves the edit from the send button instead of sending a new message', () => {
        const state = editState();
        mockEditComposer = state;

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('send-typed'));

        expect(state.onSave).toHaveBeenCalledTimes(1);
        expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('types into the draft, not into the new message', () => {
        const state = editState();
        mockEditComposer = state;

        render(<ChannelRoomPage />);
        fireEvent.change(screen.getByTestId('composer-input'), { target: { value: '고친 내용' } });

        expect(state.onDraftChange).toHaveBeenCalledWith('고친 내용');
    });

    it('gives back the unsent message once the edit closes', () => {
        const { rerender } = render(<ChannelRoomPage />);
        fireEvent.change(screen.getByTestId('composer-input'), { target: { value: '보내려던 말' } });

        mockEditComposer = editState();
        rerender(<ChannelRoomPage />);
        expect(screen.getByTestId('composer-input')).toHaveValue('고치는 중');

        mockEditComposer = undefined;
        rerender(<ChannelRoomPage />);
        expect(screen.getByTestId('composer-input')).toHaveValue('보내려던 말');
        expect(screen.queryByTestId('composer-edit-bar')).not.toBeInTheDocument();
    });

    it('leaves the field open in a locked room and closes it only while the save is in flight', () => {
        mockInputLocked = true;
        mockEditComposer = editState();
        const { rerender } = render(<ChannelRoomPage />);
        expect(screen.getByTestId('composer-input')).not.toBeDisabled();

        mockEditComposer = editState({ isSaving: true });
        rerender(<ChannelRoomPage />);
        expect(screen.getByTestId('composer-input')).toBeDisabled();
    });

    it('holds the bottom pin while editing, and only then', () => {
        const { rerender } = render(<ChannelRoomPage />);
        expect(mockChatScrollArgs).toEqual(
            expect.objectContaining({ holdBottomPin: false, suppressAutoScroll: false })
        );

        mockEditComposer = editState();
        rerender(<ChannelRoomPage />);

        expect(mockChatScrollArgs).toEqual(expect.objectContaining({ holdBottomPin: true, suppressAutoScroll: false }));
    });

    it('raises no @ list from the text of an edit, during it or after it closes', () => {
        mockActiveMemberIds = ['peer', 'uid-b'];
        mockMembers = [
            { id: 'peer', name: 'Minsu' },
            { id: 'uid-b', name: 'Me' },
        ];
        mockEditComposer = editState({ draft: 'hi @' });
        const { rerender } = render(<ChannelRoomPage />);
        const field = screen.getByTestId('composer-input') as HTMLTextAreaElement;
        field.setSelectionRange(4, 4);
        fireEvent.keyUp(field);
        fireEvent.click(field);

        mockEditComposer = undefined;
        rerender(<ChannelRoomPage />);

        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    it('hides the waiting photos and the padlock while editing', () => {
        mockAttachStrip = true;
        mockInputLocked = true;
        mockEditComposer = editState();

        render(<ChannelRoomPage />);

        expect(screen.queryByTestId('attach-strip')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'chat.inputLock.unlock' })).not.toBeInTheDocument();
    });
});

describe('ChannelRoomPage — the cloud a write is addressed to', () => {
    it("sends to the room's own cloud, not the selected one", () => {
        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('send'));

        expect(mockSendMessage).toHaveBeenCalledWith('cloud-b', { channelId: 'ch1', content: 'hello' });
    });

    it('falls back to the selected cloud when the row names none', () => {
        mockChannel = { id: 'ch1', cid: '', stereo: 'private', memberIds: [] };

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('send'));

        expect(mockSendMessage).toHaveBeenCalledWith('cloud-a', expect.anything());
    });

    it('hands a failed row to the retry as it is, so it goes back to its own cloud', () => {
        mockMessages = [failedRow()];

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('retry-tmp-1'));

        expect(mockRetryMessage).toHaveBeenCalledWith(expect.objectContaining({ id: 'tmp-1', cid: 'cloud-b' }));
        expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it("removes a failed row from its own cloud's partition", () => {
        mockMessages = [failedRow()];

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('delete-tmp-1'));

        expect(mockDeleteMessage).toHaveBeenCalledWith('cloud-b', 'tmp-1');
    });
});

describe("ChannelRoomPage — recognising me by the room's cloud", () => {
    it("registers the join cursors under the room's cloud with my uid there added to the roster", () => {
        render(<ChannelRoomPage />);

        const [cid, channelId, , allMemberIds] = lastJoinPositionsArgs();
        expect(cid).toBe('cloud-b');
        expect(channelId).toBe('ch1');
        expect(allMemberIds).toEqual(['peer', 'uid-b']);
        expect(allMemberIds).not.toContain('uid-a');
    });

    it("reads me as a member when the roster holds my uid in the room's cloud", () => {
        mockChannel = { id: 'ch1', cid: 'cloud-b', stereo: 'private', memberIds: ['peer', 'uid-b'] };

        render(<ChannelRoomPage />);

        const isMember = lastJoinPositionsArgs()[5];
        expect(isMember).toBe(true);
    });

    it("does not read me as a member on the strength of another cloud's uid", () => {
        mockChannel = { id: 'ch1', cid: 'cloud-b', stereo: 'private', memberIds: ['peer', 'uid-a'] };

        render(<ChannelRoomPage />);

        const isMember = lastJoinPositionsArgs()[5];
        expect(isMember).toBe(false);
    });
});

describe('ChannelRoomPage — staying in my own room during a switch', () => {
    it("does not bounce me out of my self-chat in the room's cloud while the session is still another cloud's", () => {
        mockChannel = { id: 'ch1', cid: 'cloud-b', stereo: 'self', ownerId: 'uid-b', memberIds: ['uid-b'] };

        render(<ChannelRoomPage />);

        expect(toast).not.toHaveBeenCalledWith({ title: 'chat.notAMember' });
    });

    it('still leaves a self-chat that belongs to somebody else in that cloud', () => {
        mockChannel = { id: 'ch1', cid: 'cloud-b', stereo: 'self', ownerId: 'someone', memberIds: ['someone'] };

        render(<ChannelRoomPage />);

        expect(toast).toHaveBeenCalledWith({ title: 'chat.notAMember' });
    });
});

describe('ChannelRoomPage — leaving a room I am not in', () => {
    const otherPeoplesSelfChat = {
        id: 'ch1',
        cid: 'cloud-b',
        stereo: 'self',
        ownerId: 'someone',
        memberIds: ['someone'],
    };

    it('leaves through the stack policy as an eviction to home', () => {
        mockChannel = otherPeoplesSelfChat as Partial<DomainChannel>;

        render(<ChannelRoomPage />);

        expect(mockEnterStack).toHaveBeenCalledWith('eviction', '/');
    });

    it('leaves once, however often the screen re-renders before it unmounts', () => {
        mockChannel = otherPeoplesSelfChat as Partial<DomainChannel>;
        const { rerender } = render(<ChannelRoomPage />);

        mockChannel = { ...otherPeoplesSelfChat } as Partial<DomainChannel>;
        rerender(<ChannelRoomPage />);

        expect(mockEnterStack).toHaveBeenCalledTimes(1);
        expect(toast).toHaveBeenCalledTimes(1);
    });

    it('leaves a group the server refused whose roster no longer lists me', () => {
        mockIsRefused = true;

        render(<ChannelRoomPage />);

        expect(mockEnterStack).toHaveBeenCalledWith('eviction', '/');
    });

    it('stays quiet while an eviction from above is passing through', () => {
        mockIsRefused = true;
        mockEvictionLanding = true;

        render(<ChannelRoomPage />);

        expect(toast).not.toHaveBeenCalled();
        expect(mockEnterStack).not.toHaveBeenCalled();
    });

    it('stays in a room I am in', () => {
        render(<ChannelRoomPage />);

        expect(mockEnterStack).not.toHaveBeenCalled();
    });
});

describe('ChannelRoomPage — mentions', () => {
    const field = () => screen.getByTestId('composer-input') as HTMLTextAreaElement;
    const type = (value: string) => fireEvent.change(field(), { target: { value } });

    beforeEach(() => {
        mockActiveMemberIds = ['peer', 'uid-b'];
        mockMembers = [
            { id: 'peer', name: 'Minsu' },
            { id: 'uid-b', name: 'Me' },
        ];
    });

    it('lists everyone, the other members and then me for an @, and sends the picked one with the text', async () => {
        render(<ChannelRoomPage />);

        type('hi @');
        const listbox = screen.getByRole('listbox', { name: 'chat.mention.listLabel' });
        expect(listbox).toBeInTheDocument();
        expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual([
            'chat.mention.everyone@chat.mention.everyoneWord · chat.mention.everyoneHint',
            'Minsu',
            'Me',
        ]);

        fireEvent.click(screen.getByRole('option', { name: 'Minsu' }));
        expect(field().value).toBe('hi @Minsu ');
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

        await act(async () => {
            fireEvent.click(screen.getByTestId('send-typed'));
        });
        expect(mockSendMessage).toHaveBeenCalledWith('cloud-b', {
            channelId: 'ch1',
            content: 'hi @Minsu',
            mention: { userIds: ['peer'] },
        });
    });

    it('sends a mention of me when I pick myself', async () => {
        render(<ChannelRoomPage />);

        type('@');
        fireEvent.click(screen.getByRole('option', { name: 'Me' }));
        expect(field().value).toBe('@Me ');

        await act(async () => {
            fireEvent.click(screen.getByTestId('send-typed'));
        });
        expect(mockSendMessage).toHaveBeenCalledWith('cloud-b', {
            channelId: 'ch1',
            content: '@Me',
            mention: { userIds: ['uid-b'] },
        });
    });

    it('sends no mention for a name typed by hand', async () => {
        render(<ChannelRoomPage />);

        type('hi @Minsu');
        await act(async () => {
            fireEvent.click(screen.getByTestId('send-typed'));
        });
        expect(mockSendMessage).toHaveBeenCalledWith('cloud-b', { channelId: 'ch1', content: 'hi @Minsu' });
    });

    it('sends the mention with a caption, and keeps it for a caption that comes back unsent', async () => {
        mockSendPicked.mockReset().mockReturnValue(true);
        mockAttachReady = true;
        render(<ChannelRoomPage />);

        type('@');
        fireEvent.click(screen.getByRole('option', { name: 'Minsu' }));
        fireEvent.click(screen.getByTestId('send-typed'));
        expect(mockSendPicked).toHaveBeenCalledWith('@Minsu', { userIds: ['peer'] });
        expect(field().value).toBe('');

        mockAttachReady = false;
        act(() => mockAttachInput.onUnsentText?.('@Minsu'));
        expect(field().value).toBe('@Minsu');
        await act(async () => {
            fireEvent.click(screen.getByTestId('send-typed'));
        });
        expect(mockSendMessage).toHaveBeenCalledWith('cloud-b', {
            channelId: 'ch1',
            content: '@Minsu',
            mention: { userIds: ['peer'] },
        });
    });

    it('offers no list in a 1:1', () => {
        mockChannel = { id: 'ch1', cid: 'cloud-b', stereo: 'dm', memberIds: ['peer', 'uid-b'] };
        render(<ChannelRoomPage />);

        type('@');
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
});

describe('ChannelRoomPage — photos', () => {
    const failedImageRow = () =>
        failedRow({ content: '', upload$$: [{ localStatus: 'failed', localThumbUrl: 'blob:1' }] } as never);

    beforeEach(() => {
        mockSendImagesInputs.length = 0;
        mockImageRetry.mockReset();
        mockImageCanRetry = true;
        mockAttachReady = false;
        mockPanelOpen = false;
        mockAttachStrip = false;
        mockFollowFooter.mockReset();
        mockSendPicked.mockReset().mockReturnValue(true);
        mockClosePanel.mockReset();
    });

    const field = () => screen.getByTestId('composer-input') as HTMLTextAreaElement;

    it('sends the photos picked in the panel with the text as their caption, and clears the field', () => {
        mockAttachReady = true;
        mockPanelOpen = true;
        render(<ChannelRoomPage />);
        fireEvent.change(field(), { target: { value: 'hello' } });

        expect(screen.getByTestId('send')).toHaveAttribute('data-send-ready', 'true');
        fireEvent.click(screen.getByTestId('send'));

        expect(mockSendPicked).toHaveBeenCalledWith('hello', undefined);
        expect(mockSendMessage).not.toHaveBeenCalled();
        expect(field().value).toBe('');
    });

    it('sends the photos waiting above the field, the panel closed, with the text as their caption', () => {
        mockAttachReady = true;
        mockAttachStrip = true;
        render(<ChannelRoomPage />);
        fireEvent.change(field(), { target: { value: 'hello' } });

        expect(screen.getByTestId('send')).toHaveAttribute('data-send-ready', 'true');
        fireEvent.click(screen.getByTestId('send'));

        expect(mockSendPicked).toHaveBeenCalledWith('hello', undefined);
        expect(mockSendMessage).not.toHaveBeenCalled();
        expect(field().value).toBe('');
    });

    it('puts the waiting photos inside the composer bar, directly above the field', () => {
        mockAttachStrip = true;
        render(<ChannelRoomPage />);

        const strip = screen.getByTestId('attach-strip');
        expect(strip.parentElement).toBe(field().parentElement);
        expect(strip.compareDocumentPosition(field()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('sends the text as a message of its own while nothing is picked', () => {
        render(<ChannelRoomPage />);

        expect(screen.getByTestId('send')).toHaveAttribute('data-send-ready', 'false');
        fireEvent.click(screen.getByTestId('send'));

        expect(mockSendPicked).not.toHaveBeenCalled();
        expect(mockSendMessage).toHaveBeenCalledWith('cloud-b', { channelId: 'ch1', content: 'hello' });
    });

    it('sends the text as usual when the panel turns out to have nothing to send', () => {
        mockAttachReady = true;
        mockSendPicked.mockReturnValue(false);
        render(<ChannelRoomPage />);

        fireEvent.click(screen.getByTestId('send'));

        expect(mockSendMessage).toHaveBeenCalledWith('cloud-b', { channelId: 'ch1', content: 'hello' });
    });

    it('closes the attach panel when the field takes focus, for the keyboard', () => {
        render(<ChannelRoomPage />);

        act(() => field().focus());

        expect(mockClosePanel).toHaveBeenCalledTimes(1);
    });

    it('keeps the composer above the attach panel, as it does above the keyboard, and hands the panel its bar', () => {
        render(<ChannelRoomPage />);

        const composer = field().parentElement as HTMLElement;
        expect(composer.style.paddingBottom).toBe(COMPOSER_PADDING_BOTTOM);
        expect(mockAttachInput.composerRef?.current).toBe(composer);
        expect(composer.className).not.toMatch(/transition/);
    });

    it('keeps the list clear of the composer through the attach panel’s slide without rendering each frame', () => {
        render(<ChannelRoomPage />);
        const list = document.querySelector('.flex-col-reverse') as HTMLElement;

        act(() => mockAttachInput.onComposerSlide?.(true));

        const follow = mockFollowFooter.mock.calls.at(-1)?.[0] as (height: number) => void;
        follow(402);
        expect(list.style.paddingBottom).toBe('418px');
        follow(260.5);
        expect(list.style.paddingBottom).toBe('276.5px');

        act(() => mockAttachInput.onComposerSlide?.(false));

        expect(mockFollowFooter).toHaveBeenLastCalledWith(null);
    });

    it('puts a caption whose photos could not go back in an empty field, and leaves new text alone', () => {
        render(<ChannelRoomPage />);

        act(() => mockAttachInput.onUnsentText?.('caption'));
        expect(field().value).toBe('caption');

        fireEvent.change(field(), { target: { value: 'newer' } });
        act(() => mockAttachInput.onUnsentText?.('caption'));
        expect(field().value).toBe('newer');
    });

    it("sends photos to the room's own cloud, like a text", () => {
        render(<ChannelRoomPage />);

        expect(mockSendImagesInputs.at(-1)).toEqual({ cid: 'cloud-b', channelId: 'ch1' });
    });

    it('retries a failed image row through the image send, not the text path', () => {
        mockMessages = [failedImageRow()];

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('retry-tmp-1'));

        expect(mockImageRetry).toHaveBeenCalledWith('tmp-1');
        expect(mockRetryMessage).not.toHaveBeenCalled();
    });

    it('says to delete an image row whose files a reload took away', () => {
        mockImageCanRetry = false;
        mockMessages = [failedImageRow()];

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('retry-tmp-1'));

        expect(mockImageRetry).not.toHaveBeenCalled();
        expect(toast).toHaveBeenCalledWith({ title: 'chat.attach.cannotRetry' });
    });

    it('opens the action sheet on a sent image-only message, telling it there is no text', () => {
        mockMessages = [
            failedRow({ id: 'ch1:9', chatNo: 9, isFailed: false, content: '', upload$$: [{ id: 'u1' }] } as never),
        ];

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('press-ch1:9'));

        expect(screen.getByTestId('action-sheet')).toHaveAttribute('data-has-text', 'false');
    });

    it('keeps the sheet shut on an image-only row that never landed', () => {
        mockMessages = [failedImageRow()];

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('press-tmp-1'));

        expect(screen.queryByTestId('action-sheet')).not.toBeInTheDocument();
    });
});

describe('ChannelRoomPage — a sent message stacking onto the list', () => {
    const pendingRow = (over: Partial<ClientChatView> = {}): Partial<ClientChatView> =>
        failedRow({ id: 'optimistic-1', tempId: 'optimistic-1', isFailed: false, isPending: true, ...over });

    it('plays the entrance for my pending row only', () => {
        mockMessages = [failedRow({ id: 'c0', isFailed: false, isOwner: false, timestamp: new Date(0) }), pendingRow()];
        render(<ChannelRoomPage />);

        expect([...mockStackInMounts].sort()).toEqual([false, true]);
    });

    it('keeps the same row when the server answer swaps the optimistic id, so the entrance plays once', () => {
        mockMessages = [pendingRow()];
        const { rerender } = render(<ChannelRoomPage />);

        mockMessages = [pendingRow({ id: 'c1', chatNo: 1, isPending: false })];
        rerender(<ChannelRoomPage />);

        expect(screen.getByTestId('retry-c1')).toBeInTheDocument();
        expect(mockStackInMounts).toEqual([true]);
    });
});

describe('ChannelRoomPage — texts a closed app left unsent', () => {
    afterEach(() => jest.useRealTimers());

    it('gives each its own status the moment it has been pending for a minute, with nothing else updating', () => {
        jest.useFakeTimers({ now: new Date(2026, 0, 1, 12, 0, 10) });
        const left = (id: string): Partial<ClientChatView> =>
            failedRow({
                id,
                tempId: id,
                isFailed: false,
                isPending: true,
                createdAtMs: Date.now(),
                timestamp: new Date(),
            });
        mockMessages = [left('left-1'), left('left-2')];
        render(<ChannelRoomPage />);

        act(() => jest.advanceTimersByTime(59_000));
        expect(screen.getByTestId('row-left-1')).toHaveAttribute('data-status', 'false');
        expect(screen.getByTestId('row-left-2')).toHaveAttribute('data-status', 'true');

        act(() => jest.advanceTimersByTime(2_000));
        expect(screen.getByTestId('row-left-1')).toHaveAttribute('data-status', 'true');
        expect(screen.getByTestId('row-left-2')).toHaveAttribute('data-status', 'true');
    });
});

describe('ChannelRoomPage — a message from someone else stacking onto the list', () => {
    const theirs = (chatNo: number, ageMs: number): Partial<ClientChatView> =>
        failedRow({
            id: `c${chatNo}`,
            chatNo,
            isFailed: false,
            isOwner: false,
            createdAtMs: Date.now() - ageMs,
            timestamp: new Date(Date.now() - ageMs),
        });

    beforeEach(() => {
        mockMyJoin = { id: 'ch1@uid-b', readNo: 2, chatNo: 2 };
    });

    it('leaves a fresh message still before the landing is decided', () => {
        mockMyJoin = null;
        mockMessages = [theirs(1, 60_000)];
        const { rerender } = render(<ChannelRoomPage />);

        mockMessages = [theirs(1, 60_000), theirs(2, 0)];
        rerender(<ChannelRoomPage />);

        expect(mockStackInMounts).toEqual([false, false]);
    });

    it('plays the entrance for a fresh message that lands while I am at the bottom', () => {
        mockMessages = [theirs(1, 60_000)];
        const { rerender } = render(<ChannelRoomPage />);

        mockMessages = [theirs(1, 60_000), theirs(2, 0)];
        rerender(<ChannelRoomPage />);

        expect(mockStackInMounts).toEqual([false, true]);
    });

    it('leaves a catch-up message created long ago still', () => {
        mockMessages = [theirs(1, 600_000)];
        const { rerender } = render(<ChannelRoomPage />);

        mockMessages = [theirs(1, 600_000), theirs(2, 300_000)];
        rerender(<ChannelRoomPage />);

        expect(mockStackInMounts).toEqual([false, false]);
    });

    it('leaves a fresh message still while I am reading history', () => {
        mockMessages = [theirs(1, 60_000)];
        const { rerender } = render(<ChannelRoomPage />);
        (mockChatScrollArgs.readingHistoryRef as { current: boolean }).current = true;

        mockMessages = [theirs(1, 60_000), theirs(2, 0)];
        rerender(<ChannelRoomPage />);

        expect(mockStackInMounts).toEqual([false, false]);
    });
});

describe('ChannelRoomPage — the composer draft', () => {
    const field = () => screen.getByTestId('composer-input') as HTMLTextAreaElement;
    const drafts = () => useComposerDraftStore.getState().texts;

    beforeEach(() => {
        mockAttachReady = false;
        mockSendPicked.mockReset().mockReturnValue(true);
    });

    it('opens the room on the text left in its composer, and keeps what is typed as its draft', () => {
        useComposerDraftStore.getState().setText('ch1', 'half a thought');
        render(<ChannelRoomPage />);

        expect(field().value).toBe('half a thought');
        fireEvent.change(field(), { target: { value: 'a whole thought' } });
        expect(drafts()).toEqual({ ch1: 'a whole thought' });
    });

    it('hands the attach flow the room as its scope', () => {
        render(<ChannelRoomPage />);

        expect((mockAttachInput as { scope?: string }).scope).toBe('ch1');
    });

    it('swaps to the next room’s draft when the route moves without remounting, and back again', () => {
        useComposerDraftStore.getState().setText('ch2', 'for the other room');
        const { rerender } = render(<ChannelRoomPage />);
        fireEvent.change(field(), { target: { value: 'for this room' } });

        mockChannelId = 'ch2';
        rerender(<ChannelRoomPage />);
        expect(field().value).toBe('for the other room');
        expect((mockAttachInput as { scope?: string }).scope).toBe('ch2');

        mockChannelId = 'ch1';
        rerender(<ChannelRoomPage />);
        expect(field().value).toBe('for this room');
    });

    it('lets the draft go once the text is sent', () => {
        useComposerDraftStore.getState().setText('ch1', 'hello');
        render(<ChannelRoomPage />);

        fireEvent.click(screen.getByTestId('send'));

        expect(mockSendMessage).toHaveBeenCalledTimes(1);
        expect(field().value).toBe('');
        expect(drafts()).toEqual({});
    });

    it('lets the draft go once it is sent as the caption of what the attach flow had waiting', () => {
        mockAttachReady = true;
        useComposerDraftStore.getState().setText('ch1', 'hello');
        render(<ChannelRoomPage />);

        fireEvent.click(screen.getByTestId('send'));

        expect(mockSendPicked).toHaveBeenCalledWith('hello', undefined);
        expect(drafts()).toEqual({});
    });
});

describe('ChannelRoomPage — every row a jump can land on', () => {
    const systemRow = (over: Partial<ClientChatView>): Partial<ClientChatView> => ({
        id: 'ch1:5',
        channelId: 'ch1',
        chatNo: 5,
        isSystem: true,
        stereo: 'system',
        ownerId: 'peer',
        ownerName: 'peer',
        timestamp: new Date(1),
        ...over,
    });

    it('anchors a join notice by its chatNo', () => {
        mockMessages = [systemRow({ subType: 'join' })];
        const { container } = render(<ChannelRoomPage />);

        expect(container.querySelector('[data-chat-no="5"]')).not.toBeNull();
    });

    it('strips ?chatNo= from a copy, leaving the params it read intact for a re-run', () => {
        mockSearch = 'chatNo=5';
        render(<ChannelRoomPage />);
        mockSearch = '';

        const update = mockSetSearchParams.mock.calls.at(-1)[0];
        const handed = new URLSearchParams('chatNo=5&keep=1');
        const next = update(handed);

        expect(handed.get('chatNo')).toBe('5');
        expect(next.get('chatNo')).toBeNull();
        expect(next.get('keep')).toBe('1');
    });

    it('anchors a legacy notice, whose stored sentence is what search matches', () => {
        mockMessages = [systemRow({ content: 'peer님이 들어왔습니다.' })];
        const { container } = render(<ChannelRoomPage />);

        expect(container.querySelector('[data-chat-no="5"]')).not.toBeNull();
    });
});

describe('ChannelRoomPage — a gap in the cached history', () => {
    const textRow = (chatNo: number): Partial<ClientChatView> => ({
        id: `ch1:${chatNo}`,
        channelId: 'ch1',
        chatNo,
        content: `message ${chatNo}`,
        isSystem: false,
        ownerId: 'peer',
        ownerName: 'peer',
        timestamp: new Date(2026, 9, 15, 9, 0, chatNo),
    });

    const elementAfter = (container: HTMLElement, chatNo: number) =>
        container.querySelector(`[data-chat-no="${chatNo}"]`)?.nextElementSibling ?? null;

    it('draws a divider between the two runs, above the newer one', () => {
        mockMessages = [textRow(5), textRow(40)];
        mockGaps = [{ olderNo: 5, newerNo: 40, missing: 34 }];
        const { container } = render(<ChannelRoomPage />);

        expect(container.querySelectorAll('[data-chat-gap]')).toHaveLength(1);
        expect(elementAfter(container, 40)).toHaveAttribute('data-chat-gap');
        expect(screen.getByText('chat.room.gap.load')).toBeInTheDocument();
    });

    it('puts the divider above the first drawn row when the row above the gap is not drawn', () => {
        mockMessages = [textRow(5), textRow(41)];
        mockGaps = [{ olderNo: 5, newerNo: 40, missing: 34 }];
        const { container } = render(<ChannelRoomPage />);

        expect(elementAfter(container, 41)).toHaveAttribute('data-chat-gap');
    });

    it('draws a divider for each of two gaps that land on the same drawn row', () => {
        mockMessages = [textRow(5), textRow(40)];
        mockGaps = [
            { olderNo: 5, newerNo: 20, missing: 14 },
            { olderNo: 20, newerNo: 40, missing: 19 },
        ];
        const { container } = render(<ChannelRoomPage />);

        expect(container.querySelectorAll('[data-chat-gap]')).toHaveLength(2);
    });

    it('draws nothing where there is no gap', () => {
        mockMessages = [textRow(5), textRow(40)];
        const { container } = render(<ChannelRoomPage />);

        expect(container.querySelector('[data-chat-gap]')).toBeNull();
    });

    it('fills the gap when the divider is tapped', () => {
        mockMessages = [textRow(5), textRow(40)];
        mockGaps = [{ olderNo: 5, newerNo: 40, missing: 34 }];
        render(<ChannelRoomPage />);

        fireEvent.click(screen.getByText('chat.room.gap.load'));

        expect(mockFillGap).toHaveBeenCalledWith(mockGaps[0], expect.stringMatching(/^(newer|older)$/));
    });
});
