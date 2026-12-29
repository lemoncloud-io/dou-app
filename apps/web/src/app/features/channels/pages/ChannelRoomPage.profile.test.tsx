import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

import type { AvatarRef } from '@chatic/runtime-react';

import type { ClientChatView, DomainChannel } from '../types';

let mockChannel: (Partial<DomainChannel> & { isSelfChat?: boolean }) | null = null;
let mockMessages: Partial<ClientChatView>[] = [];
let mockDmPeer: { id: string; profileNick?: string; avatar?: AvatarRef } | null = null;
let mockProfileMap = new Map<string, { nick?: string; thumbnail?: string }>();
const mockNavigate = jest.fn();
let mockHeaderProps: Record<string, any> = {};
let mockDialogProps: Record<string, any> = {};

const mockStartDm = jest.fn();
let mockStartDmAvailable = false;
const mockUseStartDm = () => ({ startDm: mockStartDm, isStarting: false, isAvailable: mockStartDmAvailable });

jest.mock('react-router-dom', () => ({
    useParams: () => ({ channelId: 'ch1' }),
    useSearchParams: () => [new URLSearchParams(), jest.fn()],
    useLocation: () => ({ state: null }),
    useNavigationType: () => 'PUSH',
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
    useNavigateWithTransition: () => mockNavigate,
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            useSessionIdentity: () => ({ userId: 'me' }),
            useUidInCloud: () => 'me',
            useRuntimeProfile: () => ({ isGuest: false, isCloudActive: true }),
            useSessionSelection: () => ({ selectedCloudId: 'cloud-a', selectedSiteId: 'S:active' }),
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
    AvatarGroup: () => null,
    DefaultAvatar: () => null,
    ImageAvatar: () => null,
    MessageInput: () => null,
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    ChatRoomHeader: (props: any) => {
        mockHeaderProps = props;
        return null;
    },
}));
jest.mock('@chatic/design-system-chat-mobile', () => ({
    DateDivider: () => null,
    FloatingDateChip: () => null,
    JumpPill: () => null,
    SystemNotice: () => null,
}));
jest.mock('../../../bridge', () => ({ appBridge: {} }));
jest.mock('../../../runtime/logging/pushEntryRegistry', () => ({ pushEntryRegistry: { consume: () => null } }));
jest.mock('../../../navigation', () => ({
    useStackNavigate: () => jest.fn(),
    useScreenBack: () => jest.fn(),
    isEvictionLanding: () => false,
}));
jest.mock('../../../ui/hooks/useChromeInsets', () => ({
    useChromeInsets: () => ({
        headerRef: { current: null },
        footerRef: { current: null },
        headerHeight: 0,
        footerHeight: 0,
        followFooter: jest.fn(),
    }),
}));
jest.mock('../stores/useRecentEmojiStore', () => ({ useRecentEmojiStore: () => jest.fn() }));
jest.mock('../components/ChannelMessageRow', () => ({
    MemoChannelMessageRow: ({ message, onOpenProfile, ownerDisplayName, ownerAvatar }: any) => (
        <button
            data-testid={`sender-${message.id}`}
            onClick={() => onOpenProfile?.({ id: message.ownerId, name: ownerDisplayName, avatar: ownerAvatar })}
        />
    ),
}));
jest.mock('../components/MemberProfileDialog', () => ({
    MemberProfileDialog: (props: any) => {
        mockDialogProps = props;
        return props.open ? <div data-testid="profile-dialog" /> : null;
    },
}));
jest.mock('../components/ConfirmDialog', () => ({ ConfirmDialog: () => null }));
jest.mock('../components/RoomSearchHeader', () => ({
    RoomSearchHeader: ({ onCancel }: { onCancel: () => void }) => (
        <button type="button" data-testid="room-search-header" onClick={onCancel} />
    ),
}));
jest.mock('../components/RoomSearchResultsSheet', () => ({ RoomSearchResultsSheet: () => null }));
jest.mock('../components/RoomSearchNavBar', () => ({
    RoomSearchNavBar: () => <div data-testid="room-search-nav" />,
}));
jest.mock('../hooks/useStackIn', () => ({ useStackIn: () => undefined }));
jest.mock('../components/DmInviteFooter', () => ({ DmInviteFooter: () => null }));
jest.mock('../components/EmojiPickerSheet', () => ({ EmojiPickerSheet: () => null }));
jest.mock('../components/MessageDetailDialog', () => ({ MessageDetailDialog: () => null }));
jest.mock('../components/MessageContextMenu', () => ({
    ...jest.requireActual('../components/MessageContextMenu'),
    MessageContextMenu: () => null,
}));
jest.mock('../../share/components/MessageShareSheet', () => ({ MessageShareSheet: () => null }));
jest.mock('../components/ReactionDetailSheet', () => ({ ReactionDetailSheet: () => null }));
jest.mock('../components/RoomIntro', () => ({ RoomIntro: () => null }));
jest.mock('../components/RoomSkeleton', () => ({ RoomSkeleton: () => null }));
jest.mock('../hooks/useSendImages', () => ({
    useSendImages: () => ({ sendImages: jest.fn(), retry: jest.fn(), canRetry: () => true, discard: jest.fn() }),
}));
jest.mock('../hooks/useVoiceMessage', () => ({
    useVoiceMessage: () => ({ canRecord: true, open: jest.fn(), sheet: null }),
}));
jest.mock('../components/ChatImageAttach', () => ({
    useChatImageAttach: () => ({
        button: null,
        strip: null,
        overlays: null,
        panelOpen: false,
        sendReady: false,
        sendPicked: jest.fn(),
        closePanel: jest.fn(),
    }),
}));
jest.mock('../lib', () => ({
    ...jest.requireActual('../lib/channelStereoPolicy'),
    resolveChannelAvatar: () => ({ avatar: { kind: 'none' } }),
}));
jest.mock('../hooks', () => ({
    useStartDm: () => mockUseStartDm(),
    useRoomOpenTrace: () => undefined,
    useRoomSyncTrace: () => undefined,
    useChannel: () => ({ channel: mockChannel, isLoading: false, isError: false, isForbidden: false }),
    useChannelJoins: () => ({ joins: [], myJoin: null, activeMemberIds: [], cursorByUser: new Map() }),
    useChannelMembers: () => ({ members: [] }),
    useChannelProfiles: () => ({ profileMap: mockProfileMap }),
    useChannelTitle: () => 'room',
    useChatInputLock: () => ({ isAvailable: false, isLocked: false, setLocked: () => undefined }),
    useChatMutations: () => ({
        sendMessage: jest.fn(),
        retryMessage: jest.fn(),
        deleteMessage: jest.fn(),
    }),
    useMessageEditing: () => ({
        isEditing: false,
        composer: undefined,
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
        isLoading: false,
        isEmpty: mockMessages.length === 0,
        isLoadingMore: false,
        hasMore: false,
        loadMore: jest.fn(),
        loadUntil: jest.fn(),
        gaps: [],
        gapStatus: new Map(),
        fillGap: jest.fn(),
        revalidateAround: jest.fn(),
    }),
    useRoomJumpPills: () => ({ pill: null, checkInView: jest.fn() }),
    useChatScroll: () => ({ containerRef: { current: null }, handleScroll: jest.fn(), hasPendingRestore: () => false }),
    useDmInviteState: () => ({ state: { kind: 'present' }, countdown: null, resolveReinvitePrefill: jest.fn() }),
    useDmPeer: () => mockDmPeer,
    useJoinPositions: () => ({ getReadCount: () => ({ readCount: 0, unreadCount: 0 }), isReady: false }),
    useMessageJump: () => undefined,
    useReactions: () => ({ toggleReaction: jest.fn(), failedId: null }),
    useReadMarker: () => ({ markSent: jest.fn() }),
}));

import { ChannelRoomPage } from './ChannelRoomPage';

const row = (over: Partial<ClientChatView>): Partial<ClientChatView> => ({
    id: 'm1',
    channelId: 'ch1',
    chatNo: 1,
    content: 'hi',
    isOwner: false,
    isSystem: false,
    ownerId: 'peer',
    ownerName: 'peer name',
    timestamp: new Date(1),
    ...over,
});

beforeEach(() => {
    mockChannel = {
        id: 'ch1',
        cid: 'cloud-a',
        stereo: 'private',
        ownerId: 'owner',
        memberIds: ['me', 'peer', 'owner'],
    };
    mockMessages = [];
    mockDmPeer = null;
    mockProfileMap = new Map();
    mockNavigate.mockReset();
    mockHeaderProps = {};
    mockDialogProps = {};
    mockStartDm.mockReset();
    mockStartDmAvailable = false;
});

describe('ChannelRoomPage — opening a sender from their message', () => {
    it('opens the profile with exactly what the row drew, view and report only', () => {
        mockProfileMap = new Map([['peer', { nick: 'place nick', thumbnail: 'https://x/peer.png' }]]);
        mockMessages = [row({})];

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('sender-m1'));

        expect(screen.getByTestId('profile-dialog')).toBeInTheDocument();
        expect(mockDialogProps.member).toEqual({
            id: 'peer',
            name: 'place nick',
            avatar: { kind: 'inline', src: 'https://x/peer.png' },
        });
        expect(mockDialogProps.canKick).toBe(false);
        expect(mockDialogProps.memberIsOwner).toBe(false);
    });

    it("badges the room's owner", () => {
        mockMessages = [row({ ownerId: 'owner' })];

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('sender-m1'));

        expect(mockDialogProps.memberIsOwner).toBe(true);
    });

    it('never opens my own profile', () => {
        mockMessages = [row({ ownerId: 'me' })];

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('sender-m1'));

        expect(screen.queryByTestId('profile-dialog')).not.toBeInTheDocument();
    });

    it('closes when the dialog asks to', () => {
        mockMessages = [row({})];

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('sender-m1'));
        act(() => mockDialogProps.onOpenChange(false));

        expect(screen.queryByTestId('profile-dialog')).not.toBeInTheDocument();
        expect(mockDialogProps.member).toEqual({ id: 'peer', name: 'peer name', avatar: { kind: 'none' } });
    });
});

describe('ChannelRoomPage — starting a 1:1 from a profile', () => {
    beforeEach(() => {
        mockStartDmAvailable = true;
        mockMessages = [row({})];
    });

    it("offers it in a cloud group room of the session's place, and opens it on tap", () => {
        mockChannel = { ...mockChannel, sid: 'S:active' };

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('sender-m1'));
        act(() => mockDialogProps.onStartDm());

        expect(mockStartDm).toHaveBeenCalledWith('peer');
        expect(screen.queryByTestId('profile-dialog')).not.toBeInTheDocument();
    });

    it('withholds it in a room of another place', () => {
        mockChannel = { ...mockChannel, sid: 'S:other' };

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('sender-m1'));

        expect(screen.getByTestId('profile-dialog')).toBeInTheDocument();
        expect(mockDialogProps.onStartDm).toBeUndefined();
    });

    it('withholds it in a room of another cloud under the same place id', () => {
        mockChannel = { ...mockChannel, cid: 'cloud-b', sid: 'S:active' };

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('sender-m1'));

        expect(mockDialogProps.onStartDm).toBeUndefined();
    });

    it('withholds it where the hook says no 1:1 can open', () => {
        mockStartDmAvailable = false;
        mockChannel = { ...mockChannel, sid: 'S:active' };

        render(<ChannelRoomPage />);
        fireEvent.click(screen.getByTestId('sender-m1'));

        expect(mockDialogProps.onStartDm).toBeUndefined();
    });
});

describe('ChannelRoomPage — the header', () => {
    it('turns into a search of this room from the search button, in place of the composer, and back on cancel', () => {
        mockChannel = { id: 'ch1', cid: 'cloud-a', stereo: 'private', ownerId: 'me', memberIds: ['me', 'peer'] };

        render(<ChannelRoomPage />);
        expect(mockHeaderProps.searchLabel).toBe('chat.room.openSearch');
        act(() => mockHeaderProps.onSearch());

        expect(screen.getByTestId('room-search-header')).toBeInTheDocument();
        expect(screen.getByTestId('room-search-nav')).toBeInTheDocument();

        act(() => screen.getByTestId('room-search-header').click());

        expect(screen.queryByTestId('room-search-header')).toBeNull();
        expect(screen.queryByTestId('room-search-nav')).toBeNull();
    });

    it("opens a 1:1 peer's profile from the avatar and title", () => {
        mockChannel = { id: 'ch1', cid: 'cloud-a', stereo: 'dm', ownerId: 'me', memberIds: ['me', 'peer'] };
        mockDmPeer = { id: 'peer', profileNick: 'place nick', avatar: { kind: 'inline', src: 'https://x/peer.png' } };
        mockProfileMap = new Map([['peer', { nick: 'place nick', thumbnail: 'https://x/peer.png' }]]);

        render(<ChannelRoomPage />);
        expect(mockHeaderProps.identityLabel).toBe('chat.room.openProfile');
        expect(mockHeaderProps.onMetaClick).toBeUndefined();
        act(() => mockHeaderProps.onIdentityClick());

        expect(screen.getByTestId('profile-dialog')).toBeInTheDocument();
        expect(mockDialogProps.member).toEqual({
            id: 'peer',
            name: 'place nick',
            avatar: { kind: 'inline', src: 'https://x/peer.png' },
        });
        expect(mockDialogProps.canKick).toBe(false);
    });

    it('leaves a 1:1 header inert until the peer is known', () => {
        mockChannel = { id: 'ch1', cid: 'cloud-a', stereo: 'dm', ownerId: 'me', memberIds: ['me'] };

        render(<ChannelRoomPage />);

        expect(mockHeaderProps.onIdentityClick).toBeUndefined();
    });

    it.each<[string, NonNullable<typeof mockChannel>]>([
        ['group', { id: 'ch1', cid: 'cloud-a', stereo: 'private', ownerId: 'me', memberIds: ['me', 'peer', 'p3'] }],
        ['1:1', { id: 'ch1', cid: 'cloud-a', stereo: 'dm', ownerId: 'me', memberIds: ['me', 'peer'] }],
        [
            'self chat',
            { id: 'ch1', cid: 'cloud-a', stereo: 'self', isSelfChat: true, ownerId: 'me', memberIds: ['me'] },
        ],
    ])('opens settings straight from the ⋯ button in a %s, with no menu', (_kind, channel) => {
        mockChannel = channel;

        render(<ChannelRoomPage />);
        expect(mockHeaderProps.moreMenu).toBeUndefined();
        expect(mockHeaderProps.moreLabel).toBe('chat.room.openSettings');
        mockHeaderProps.onMore();

        expect(mockNavigate).toHaveBeenCalledWith('/channels/ch1/settings', { state: { roomDistance: 1 } });
    });

    it("opens settings from a group's participant stack, as the ⋯ button does", () => {
        render(<ChannelRoomPage />);
        expect(mockHeaderProps.onIdentityClick).toBeUndefined();
        expect(mockHeaderProps.metaLabel).toBe('chat.room.openMembers');
        mockHeaderProps.onMetaClick();

        expect(mockNavigate).toHaveBeenCalledWith('/channels/ch1/settings', { state: { roomDistance: 1 } });
    });

    it('adds nothing to a self chat header', () => {
        mockChannel = { id: 'ch1', cid: 'cloud-a', stereo: 'self', isSelfChat: true, ownerId: 'me', memberIds: ['me'] };

        render(<ChannelRoomPage />);

        expect(mockHeaderProps.onIdentityClick).toBeUndefined();
        expect(mockHeaderProps.onMetaClick).toBeUndefined();
    });
});
