import '@testing-library/jest-dom';

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type { AvatarRef } from '@chatic/runtime-react';

import { useComposerDraftStore } from '../../channels/stores/useComposerDraftStore';
import { ChannelList } from './ChannelList';
import { useNotificationStore } from '../../../stores/useNotificationStore';
import type { NotificationItem } from '../../../utils/notifications';
import { roomOpenTrace } from '../../../runtime/perf';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'ko' } }) }));
const mockNavigate = jest.fn();
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => mockNavigate,
}));
const mockUseChannelSync = jest.fn();
const mockPrefetchRoomFeed = jest.fn().mockResolvedValue(undefined);
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        sync: {
            useChannelSync: (...args: unknown[]) => mockUseChannelSync(...args),
            prefetchRoomFeed: (...args: unknown[]) => mockPrefetchRoomFeed(...args),
        },
        session: {
            useSessionIdentity: () => ({ userId: 'me' }),
            getGlobalSessionContext: () => ({ cloud: { cloudId: 'cloud-a' } }),
        },
    })
);

let mockLastChat: any = null;
let mockLastChatByChannel: Map<string, any> | null = null;
jest.mock('../../../hooks/useLastChats', () => ({
    useLastChats: () => ({
        get: (channelId: string) => mockLastChatByChannel?.get(channelId) ?? mockLastChat ?? undefined,
    }),
    useLastActivities: () => ({
        get: (channelId: string) =>
            mockLastActivityByChannel?.get(channelId) ??
            mockLastChatByChannel?.get(channelId) ??
            mockLastChat ??
            undefined,
    }),
}));
let mockLastActivityByChannel: Map<string, any> | null = null;

const mockLastChatSenders = new Map<string, string>();
jest.mock('../hooks/useLastChatSenders', () => ({ useLastChatSenders: () => mockLastChatSenders }));

jest.mock('../../../hooks', () => ({
    ...jest.requireActual('../../../hooks'),
    useMyProfile: () => ({ profile: { nick: 'MY_NICK', thumbnail: 'my-photo.png' } }),
    useBlurLastMessage: () => ({ blurLastMessage: false }),
}));

const mockDmPeers = new Map<string, { id: string; profileNick?: string; cloudName?: string; avatar?: AvatarRef }>();
const mockUpdateJoin = jest.fn().mockResolvedValue({ delivered: Promise.resolve() });
const mockLeaveChannel = jest.fn().mockResolvedValue(undefined);
const mockDeleteChannel = jest.fn().mockResolvedValue(undefined);
jest.mock('../../channels/hooks', () => ({
    useDmPeers: () => mockDmPeers,
    useJoinMutations: () => ({ updateJoin: mockUpdateJoin }),
    useChannelMutations: () => ({
        leaveChannel: mockLeaveChannel,
        deleteChannel: mockDeleteChannel,
        isPending: { leave: false, delete: false },
    }),
}));
jest.mock('../../channels/components/ConfirmDialog', () => ({
    ConfirmDialog: ({ open, title, confirmLabel, onConfirm, onOpenChange }: any) => (
        <div role="alertdialog" aria-label={title} hidden={!open}>
            <button onClick={onConfirm}>{confirmLabel}</button>
            <div data-testid="dialog-dismiss" onClick={() => onOpenChange(false)} />
        </div>
    ),
}));
const mockToast = jest.fn();
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: mockToast }),
}));

jest.mock('@chatic/design-system-primitives/components/ui/dropdown-menu', () => ({
    DropdownMenu: ({ children }: any) => <div>{children}</div>,
    DropdownMenuContent: ({ children }: any) => <div>{children}</div>,
    DropdownMenuItem: ({ children, onClick }: any) => <div onClick={onClick}>{children}</div>,
    DropdownMenuTrigger: ({ children }: any) => <div>{children}</div>,
}));

jest.mock('@chatic/design-system-components-mobile', () => ({
    IconButton: jest.requireActual('@chatic/design-system-components-mobile').IconButton,
    ActivityCountBadge: ({ variant, count }: any) =>
        count > 0 ? <span data-testid={`activity-${variant}`}>{count}</span> : null,
    Badge: ({ children }: any) => <span>{children}</span>,
    DefaultAvatar: ({ variant }: any) => <div data-testid="default-avatar" data-variant={variant} />,
    ImageAvatar: ({ src }: any) => <img alt="" src={src} data-testid="image-avatar" />,
    SubscriptionBadge: ({ tier }: any) => <span data-testid="tier-badge">{tier}</span>,
    StatusBadge: ({ label }: any) => <span data-testid="status-badge">{label}</span>,
}));
jest.mock('../hooks/useRoomListMotion', () => ({
    useRoomListMotion: () => ({ listRef: { current: null }, animate: false }),
}));
jest.mock('./ChannelUnreadBadge', () => ({
    ChannelUnreadBadge: ({ count }: any) => (count > 0 ? <span data-testid="unread">{count}</span> : null),
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    CollapsibleSection: ({ actions, children, count, open, onOpenChange }: any) => (
        <section data-count={count ?? ''} data-open={open === undefined ? '' : String(open)}>
            <button data-testid="section-toggle" onClick={() => onOpenChange?.(!open)} />
            {actions}
            {children}
        </section>
    ),
    ListRow: ({ leading, title, subtitle, subtitleIcon, trailing, onClick }: any) => (
        <div onClick={onClick}>
            <div data-testid="row-leading">{leading}</div>
            <div data-testid="row-title">{title}</div>
            {subtitleIcon && <span data-testid="row-subtitle-icon">{subtitleIcon}</span>}
            <div>{subtitle}</div>
            <div data-testid="row-trailing">{trailing}</div>
        </div>
    ),
    SwipeActionRow: ({ leadingActions = [], trailingActions = [], children, held, dismissed, onDismissed }: any) => (
        <div
            data-testid="swipe-row"
            data-held={String(!!held)}
            data-dismissed={String(!!dismissed)}
            onAnimationEnd={onDismissed}
        >
            {children}
            {leadingActions.map((action: any) => (
                <button key={action.key} data-side="leading" onClick={action.onSelect}>
                    {action.icon}
                    {action.label}
                </button>
            ))}
            {trailingActions.map((action: any) => (
                <button key={action.key} data-side="trailing" onClick={action.onSelect}>
                    {action.icon}
                    {action.label}
                </button>
            ))}
        </div>
    ),
}));
jest.mock('@chatic/design-system-assets/icons', () => ({
    IconBell: () => <i />,
    IconBellOff: ({ role, 'aria-label': label }: any) => <i role={role} aria-label={label} />,
    IconEdit: ({ role, 'aria-label': label }: any) => <i role={role} aria-label={label} />,
    IconChatAdd: () => <i />,
    IconSwipePin: () => <i data-glyph="pin" />,
    IconSwipeUnpin: () => <i data-glyph="unpin" />,
    IconSwipeBell: () => <i data-glyph="bell" />,
    IconSwipeBellOff: () => <i data-glyph="bell-off" />,
    IconSwipeLeave: () => <i data-glyph="leave" />,
    IconSwipeDelete: () => <i data-glyph="delete" />,
    IconPin: ({ role, 'aria-label': label }: any) => <i role={role} aria-label={label} />,
    IconPlus: () => <i />,
}));

jest.mock('../../../runtime/logging/divergenceReporter', () => ({ divergenceReporter: { unread: jest.fn() } }));

const makeChannel = (over: any) => ({ id: 'c1', name: '', stereo: 'group', memberNo: 3, ...over });

describe('ChannelList — 남의 셀프챗 행은 channel.get을 등록하지 않는다', () => {
    it('ownerId가 내가 아닌 self 행은 동기화 대상에서 빠진다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'U:1000030', stereo: 'self', ownerId: '1000030', memberNo: 1 })]}
                isLoading={false}
            />
        );

        expect(mockUseChannelSync).toHaveBeenCalledWith(undefined);
        expect(mockUseChannelSync).not.toHaveBeenCalledWith('U:1000030');
    });

    it('내 셀프챗은 그대로 등록한다 — 가드가 과하게 막지 않는지', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'U:me', stereo: 'self', ownerId: 'me', memberNo: 1 })]}
                isLoading={false}
            />
        );

        expect(mockUseChannelSync).toHaveBeenCalledWith('U:me');
    });

    it('ownerId를 모르면 막지 않는다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'U:1000030', stereo: 'self', memberNo: 1 })]}
                isLoading={false}
            />
        );

        expect(mockUseChannelSync).toHaveBeenCalledWith('U:1000030');
    });
});

describe('ChannelList self-chat row', () => {
    it('stereo=self 행은 커스텀 nick($join.nick)을 제목으로, MY 배지를 노출한다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[
                    makeChannel({ id: 'self1', stereo: 'self', memberNo: 1, name: '', $join: { nick: '내 메모장' } }),
                ]}
                isLoading={false}
            />
        );

        expect(screen.getByText('내 메모장')).toBeInTheDocument();
        expect(screen.getByText('MY')).toBeInTheDocument();
    });

    it('self 행은 구독 join 목록의 nick을 임베드 $join.nick보다 우선한다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[
                    makeChannel({ id: 'self1', stereo: 'self', memberNo: 1, name: '', $join: { nick: '옛닉' } }),
                ]}
                joinByChannel={new Map([['self1', { nick: '새닉' } as any]])}
                isLoading={false}
            />
        );

        expect(screen.getByText('새닉')).toBeInTheDocument();
        expect(screen.queryByText('옛닉')).not.toBeInTheDocument();
    });

    it('nick이 없는 self 행은 내 프로필 nick으로 폴백한다 (user.name UUID가 아니라)', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'self2', stereo: 'self', memberNo: 1, name: '' })]}
                isLoading={false}
            />
        );

        expect(screen.getByText('MY_NICK')).toBeInTheDocument();
    });

    it('서버 기본 nick(UUID)은 무시하고 내 프로필 nick으로 폴백한다', () => {
        const uuidNick = '6f9a03e5-5e28-424e-bc1f-1ebdb34631eb';
        render(
            <ChannelList
                sid="s1"
                channels={[
                    makeChannel({ id: 'self3', stereo: 'self', memberNo: 1, name: '', $join: { nick: uuidNick } }),
                ]}
                isLoading={false}
            />
        );

        expect(screen.getByText('MY_NICK')).toBeInTheDocument();
        expect(screen.queryByText(uuidNick)).not.toBeInTheDocument();
    });

    it('nick이 내 세션 userId와 같으면 무시하고 프로필 nick으로 폴백한다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'self4', stereo: 'self', memberNo: 1, name: '', $join: { nick: 'me' } })]}
                isLoading={false}
            />
        );

        expect(screen.getByText('MY_NICK')).toBeInTheDocument();
    });

    it('채널 목록을 마지막 메시지 시각 최신순으로 정렬한다', () => {
        mockLastChatByChannel = new Map([
            ['a', { content: 'a의 마지막', createdAtMs: 100 }],
            ['b', { content: 'b의 마지막', createdAtMs: 200 }],
        ]);
        render(
            <ChannelList
                sid="s1"
                channels={[
                    makeChannel({ id: 'a', stereo: 'group', memberNo: 1, name: 'A방' }),
                    makeChannel({ id: 'b', stereo: 'group', memberNo: 1, name: 'B방' }),
                ]}
                joinByChannel={
                    new Map([
                        ['a', { updatedAt: 900 } as any],
                        ['b', { updatedAt: 100 } as any],
                    ])
                }
                isLoading={false}
            />
        );

        const titles = screen.getAllByTestId('row-title').map(el => el.textContent);
        expect(titles).toEqual(['B방', 'A방']);
        mockLastChatByChannel = null;
    });

    it('prints the newest thread reply behind its mark and orders by it', () => {
        mockLastChatByChannel = new Map([
            ['a', { content: 'a의 일반 메시지', createdAtMs: 100 }],
            ['b', { content: 'b의 마지막', createdAtMs: 200 }],
        ]);
        mockLastActivityByChannel = new Map([['a', { content: 'a의 스레드 답글', parentId: 'a:1', createdAtMs: 300 }]]);
        render(
            <ChannelList
                sid="s1"
                channels={[
                    makeChannel({ id: 'a', stereo: 'group', memberNo: 1, name: 'A방' }),
                    makeChannel({ id: 'b', stereo: 'group', memberNo: 1, name: 'B방' }),
                ]}
                isLoading={false}
            />
        );

        expect(screen.getAllByTestId('row-title').map(el => el.textContent)).toEqual(['A방', 'B방']);
        expect(screen.getByText('chat.preview.thread')).toBeInTheDocument();
        expect(screen.queryByText('a의 일반 메시지')).not.toBeInTheDocument();
        mockLastChatByChannel = null;
        mockLastActivityByChannel = null;
    });

    describe('opening a row', () => {
        const renderRow = () =>
            render(
                <ChannelList
                    sid="s1"
                    channels={[makeChannel({ id: 'a', stereo: 'group', memberNo: 1, name: 'A방' })]}
                    isLoading={false}
                />
            );

        beforeEach(() => {
            mockNavigate.mockClear();
            mockLastChatByChannel = new Map([['a', { content: 'a의 일반 메시지', chatNo: 1, createdAtMs: 100 }]]);
            useComposerDraftStore.setState({ texts: {}, held: {} });
        });
        afterEach(() => {
            mockLastChatByChannel = null;
            mockLastActivityByChannel = null;
            useComposerDraftStore.setState({ texts: {}, held: {} });
        });

        it('opens the room, not the thread, when the row prints a thread reply', () => {
            mockLastActivityByChannel = new Map([
                ['a', { content: 'a의 스레드 답글', parentId: 'a:1', chatNo: 9, createdAtMs: 300 }],
            ]);
            renderRow();

            roomOpenTrace.reset();
            mockPrefetchRoomFeed.mockClear();
            fireEvent.click(screen.getByText('A방'));

            expect(mockNavigate).toHaveBeenCalledWith('/channels/a/room', {
                state: { channel: expect.objectContaining({ id: 'a' }) },
            });
            expect(mockNavigate).not.toHaveBeenCalledWith(expect.stringContaining('/thread/'));
            expect(roomOpenTrace.peek('a')).toBeDefined();
            expect(mockPrefetchRoomFeed).toHaveBeenCalled();
        });

        it('opens the room when the row prints a top-level message', () => {
            renderRow();

            fireEvent.click(screen.getByText('A방'));

            expect(mockNavigate).toHaveBeenCalledWith('/channels/a/room', {
                state: { channel: expect.objectContaining({ id: 'a' }) },
            });
        });

        it('opens the room when the row prints its draft over a reply', () => {
            mockLastActivityByChannel = new Map([
                ['a', { content: 'a의 스레드 답글', parentId: 'a:1', chatNo: 9, createdAtMs: 300 }],
            ]);
            useComposerDraftStore.getState().setText('a', 'half a thought');
            renderRow();

            fireEvent.click(screen.getByText('A방'));

            expect(mockNavigate).toHaveBeenCalledWith('/channels/a/room', {
                state: { channel: expect.objectContaining({ id: 'a' }) },
            });
        });
    });

    describe('a cloud 1:1 beside group rooms', () => {
        const rows = () => [
            makeChannel({ id: 'g-old', stereo: 'group', memberNo: 1, name: 'Old group', cid: '1000001', sid: 'S1' }),
            makeChannel({ id: 'S1@me@peer', stereo: 'dm', memberNo: 2, name: '', cid: '1000001', sid: 'S1' }),
            makeChannel({ id: 'g-new', stereo: 'group', memberNo: 1, name: 'New group', cid: '1000001', sid: 'S1' }),
        ];

        beforeEach(() => {
            mockDmPeers.clear();
            mockDmPeers.set('S1@me@peer', { id: 'peer', profileNick: 'Peer' });
            mockLastChatByChannel = new Map([
                ['g-old', { content: 'old', createdAtMs: 100 }],
                ['S1@me@peer', { content: 'dm', createdAtMs: 200 }],
                ['g-new', { content: 'new', createdAtMs: 300 }],
            ]);
        });

        afterEach(() => {
            mockLastChatByChannel = null;
            mockDmPeers.clear();
        });

        it('orders the 1:1 among the group rooms by the same latest-message rule', () => {
            render(<ChannelList channels={rows()} sid="S1" isLoading={false} />);

            expect(screen.getAllByTestId('row-title').map(el => el.textContent)).toEqual([
                'New group',
                'Peer',
                'Old group',
            ]);
        });

        it('pins a 1:1 to the top like a group room', () => {
            render(
                <ChannelList channels={rows()} sid="S1" isLoading={false} pinnedChannelIds={new Set(['S1@me@peer'])} />
            );

            expect(screen.getAllByTestId('row-title').map(el => el.textContent)).toEqual([
                'Peer',
                'New group',
                'Old group',
            ]);
        });
    });

    it('unread 뱃지는 channel과 join 스트림만으로 계산된다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'u1', stereo: 'group', name: '알림방', chatNo: 10, metaNo: 2 })]}
                joinByChannel={new Map([['u1', { readNo: 4, metaNo: 1 } as any]])}
                isLoading={false}
            />
        );

        expect(screen.getByTestId('unread')).toHaveTextContent('5');
    });

    it('그룹 행은 channel.name을 제목으로 쓰고 MY 배지가 없다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'g1', stereo: 'group', memberNo: 3, name: '스터디방', ownerId: 'other' })]}
                isLoading={false}
            />
        );

        expect(screen.getByText('스터디방')).toBeInTheDocument();
        expect(screen.queryByText('MY')).not.toBeInTheDocument();
    });

    it('names the member count, on group rows with two or more members only', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[
                    makeChannel({ id: 'g1', memberNo: 3, name: 'three' }),
                    makeChannel({ id: 'g2', memberNo: 1, name: 'alone' }),
                    makeChannel({ id: 'd1', stereo: 'dm', memberNo: 2 }),
                ]}
                isLoading={false}
            />
        );

        expect(screen.getByRole('img', { name: 'join.memberCount' })).toHaveTextContent('3');
    });

    it('내가 소유한 채널은 channel.name을 쓰고 내 join.nick은 무시한다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[
                    makeChannel({
                        id: 'g1',
                        stereo: 'group',
                        name: '공지방',
                        ownerId: 'me',
                        $join: { nick: '내별명' },
                    }),
                ]}
                isLoading={false}
            />
        );

        expect(screen.getByText('공지방')).toBeInTheDocument();
        expect(screen.queryByText('내별명')).not.toBeInTheDocument();
    });

    it('titles a group I am a member of by channel.name, not my join.nick', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'g1', stereo: 'group', name: '공지방', ownerId: 'other' })]}
                joinByChannel={new Map([['g1', { nick: '내별명' } as any]])}
                isLoading={false}
            />
        );

        expect(screen.getByText('공지방')).toBeInTheDocument();
        expect(screen.queryByText('내별명')).not.toBeInTheDocument();
    });

    it('멤버인데 join.nick이 없으면 channel.name으로 폴백한다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'g1', stereo: 'group', name: '공지방', ownerId: 'other' })]}
                isLoading={false}
            />
        );

        expect(screen.getByText('공지방')).toBeInTheDocument();
    });
});

describe('ChannelList — 1:1(DM) 행', () => {
    const dmChannel = (over: any = {}) =>
        makeChannel({
            id: 'dm1',
            stereo: 'dm',
            memberNo: 2,
            name: '',
            ownerId: 'me',
            cid: 'default',
            sid: 'S:relay',
            ...over,
        });

    beforeEach(() => mockDmPeers.clear());

    it('상대 프로필 닉을 제목으로 쓴다', () => {
        mockDmPeers.set('dm1', { id: 'peer', profileNick: '토끼' });

        render(<ChannelList sid="s1" channels={[dmChannel()]} isLoading={false} />);

        expect(screen.getByText('토끼')).toBeInTheDocument();
    });

    it('내가 오너여도 channel.name이 아니라 상대 닉을 쓴다', () => {
        mockDmPeers.set('dm1', { id: 'peer', profileNick: '토끼' });

        render(<ChannelList sid="s1" channels={[dmChannel({ name: '서버 이름' })]} isLoading={false} />);

        expect(screen.getByText('토끼')).toBeInTheDocument();
        expect(screen.queryByText('서버 이름')).not.toBeInTheDocument();
    });

    it('내 join.nick이 있으면 상대 닉을 이긴다', () => {
        mockDmPeers.set('dm1', { id: 'peer', profileNick: '토끼' });

        render(
            <ChannelList
                sid="s1"
                channels={[dmChannel()]}
                joinByChannel={new Map([['dm1', { nick: '토끼친구' } as any]])}
                isLoading={false}
            />
        );

        expect(screen.getByText('토끼친구')).toBeInTheDocument();
    });

    it('names a cloud 1:1 peer with no place profile by their cloud-profile name', () => {
        mockDmPeers.set('dm1', { id: 'peer', cloudName: '임마' });

        render(<ChannelList channels={[dmChannel({ cid: '1000002', sid: '10004' })]} sid="10004" isLoading={false} />);

        expect(screen.getByText('임마')).toBeInTheDocument();
    });

    it('keeps a relay 1:1 peer with no place profile on the unnamed label, cloud name or not', () => {
        mockDmPeers.set('dm1', { id: 'peer', cloudName: '임마' });

        render(<ChannelList channels={[dmChannel()]} sid="S:relay" isLoading={false} />);

        expect(screen.getByText('chat.dm.unnamedPeer')).toBeInTheDocument();
    });

    it('상대 프로필이 없으면 DM 전용 라벨로 떨어진다', () => {
        mockDmPeers.set('dm1', { id: 'peer' });

        render(<ChannelList sid="s1" channels={[dmChannel()]} isLoading={false} />);

        expect(screen.getByText('chat.dm.unnamedPeer')).toBeInTheDocument();
    });

    it('아바타로 상대 thumbnail을 쓴다 (채널 thumbnail은 무시)', () => {
        mockDmPeers.set('dm1', { id: 'peer', profileNick: '토끼', avatar: { kind: 'inline', src: 'peer.png' } });

        render(<ChannelList sid="s1" channels={[dmChannel({ thumbnail: 'channel.png' })]} isLoading={false} />);

        expect(screen.getByTestId('image-avatar')).toHaveAttribute('src', 'peer.png');
    });

    it('상대 thumbnail이 없으면 기본 아바타를 쓴다', () => {
        mockDmPeers.set('dm1', { id: 'peer', profileNick: '토끼' });

        render(<ChannelList sid="s1" channels={[dmChannel()]} isLoading={false} />);

        expect(screen.getByTestId('default-avatar')).toBeInTheDocument();
    });

    it('인원수 pill을 숨긴다 (그룹 행에는 남아 있다)', () => {
        mockDmPeers.set('dm1', { id: 'peer', profileNick: '토끼' });

        render(
            <ChannelList
                sid="s1"
                channels={[dmChannel(), makeChannel({ id: 'g1', stereo: 'group', name: '공지방', memberNo: 5 })]}
                isLoading={false}
            />
        );

        expect(screen.queryByText('2')).not.toBeInTheDocument();
        expect(screen.getByText('5')).toBeInTheDocument();
    });
});

describe('ChannelList — 초대 행 (ADR-0089 Track B)', () => {
    it('sentInvites의 각 항목을 채널 위에 행으로 보여준다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'g1', stereo: 'group', name: '공지방', ownerId: 'other' })]}
                isLoading={false}
                sentInvites={[{ id: 'invite-1', state: 'pending', name: '홍길동' } as any]}
            />
        );

        expect(screen.getByText('홍길동')).toBeInTheDocument();
        expect(screen.getByTestId('status-badge')).toHaveTextContent('contactInvite.badge.pending');
    });

    it('초대 행을 탭하면 onSelectInvite에 invite id를 넘긴다', () => {
        const onSelectInvite = jest.fn();
        render(
            <ChannelList
                sid="s1"
                channels={[]}
                isLoading={false}
                sentInvites={[{ id: 'invite-1', state: 'pending', name: '홍길동' } as any]}
                onSelectInvite={onSelectInvite}
            />
        );

        fireEvent.click(screen.getByText('홍길동'));
        expect(onSelectInvite).toHaveBeenCalledWith('invite-1');
    });

    it('채널은 없고 초대만 있으면 채널 없음 문구를 보여주지 않는다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[]}
                isLoading={false}
                sentInvites={[{ id: 'invite-1', state: 'pending', name: '홍길동' } as any]}
            />
        );

        expect(screen.queryByText('channelList.empty')).not.toBeInTheDocument();
    });

    it('채널도 초대도 없으면 기존처럼 채널 없음 문구를 보여준다', () => {
        render(<ChannelList sid="s1" channels={[]} isLoading={false} />);

        expect(screen.getByText('channelList.empty')).toBeInTheDocument();
    });
});

describe('ChannelList 아바타', () => {
    it('self 행은 내 플레이스 프로필 사진을 쓴다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'self1', stereo: 'self', memberNo: 1, name: '' })]}
                isLoading={false}
            />
        );

        expect(screen.getByTestId('image-avatar')).toHaveAttribute('src', 'my-photo.png');
    });

    it("uses a self row's own photo once one is set", () => {
        render(
            <ChannelList
                channels={[makeChannel({ id: 'self1', stereo: 'self', memberNo: 1, name: '', thumbnail: 'room.png' })]}
                isLoading={false}
                sid="S1"
            />
        );

        expect(screen.getByTestId('image-avatar')).toHaveAttribute('src', 'room.png');
    });

    it('falls back to my profile photo for a self row without its own', () => {
        render(
            <ChannelList
                channels={[makeChannel({ id: 'self1', stereo: 'self', memberNo: 1, name: '', thumbnail: '' })]}
                isLoading={false}
                sid="S1"
            />
        );

        expect(screen.getByTestId('image-avatar')).toHaveAttribute('src', 'my-photo.png');
    });

    it('그룹 행은 내 프로필 사진이 아니라 channel.thumbnail을 쓴다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'g1', stereo: 'group', name: '스터디방', thumbnail: 'room.png' })]}
                isLoading={false}
            />
        );

        expect(screen.getByTestId('image-avatar')).toHaveAttribute('src', 'room.png');
    });

    it('사진 없는 그룹 행은 2인 글리프를 쓴다 (1인 기본값이 아니라 — Figma 3164-12515)', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'g1', stereo: 'group', name: '스터디방' })]}
                isLoading={false}
            />
        );

        expect(screen.getByTestId('default-avatar')).toHaveAttribute('data-variant', 'group');
    });

    it('사진 없는 dm 행은 1인 글리프를 쓴다', () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'd1', stereo: 'dm', memberNo: 2, name: '' })]}
                isLoading={false}
            />
        );

        expect(screen.getByTestId('default-avatar')).toHaveAttribute('data-variant', 'user');
    });
});

describe('ChannelList 고정 · 알림꺼짐 표기', () => {
    const renderRow = (props: Partial<Parameters<typeof ChannelList>[0]> = {}) =>
        render(
            <ChannelList
                channels={[makeChannel({ id: 'c1', stereo: 'group', name: '스터디방', ownerId: 'me' })]}
                isLoading={false}
                {...(props as any)}
            />
        );

    it('고정된 채널은 핀 아이콘을 노출한다', () => {
        renderRow({ pinnedChannelIds: new Set(['c1']) });

        expect(screen.getByLabelText('channelList.pinned')).toBeInTheDocument();
    });

    it('고정되지 않은 채널에는 핀 아이콘이 없다', () => {
        renderRow({ pinnedChannelIds: new Set(['other']) });

        expect(screen.queryByLabelText('channelList.pinned')).not.toBeInTheDocument();
    });

    it("내 join의 notify가 'none'이면 알림꺼짐 아이콘을 노출한다", () => {
        renderRow({ joinByChannel: new Map([['c1', { notify: 'none' } as any]]) });

        expect(screen.getByLabelText('channelList.muted')).toBeInTheDocument();
    });

    it("notify가 'all'이면 알림꺼짐 아이콘이 없다", () => {
        renderRow({ joinByChannel: new Map([['c1', { notify: 'all' } as any]]) });

        expect(screen.queryByLabelText('channelList.muted')).not.toBeInTheDocument();
    });

    it('join 정보가 없으면 알림꺼짐으로 보지 않는다 (기본값은 알림 켜짐)', () => {
        renderRow();

        expect(screen.queryByLabelText('channelList.muted')).not.toBeInTheDocument();
    });

    it("notify가 'mention'이면 알림꺼짐 대신 @ 아이콘을 노출한다", () => {
        renderRow({ joinByChannel: new Map([['c1', { notify: 'mention' } as any]]) });

        expect(screen.getByLabelText('channelList.mentionOnly')).toBeInTheDocument();
        expect(screen.queryByLabelText('channelList.muted')).not.toBeInTheDocument();
    });

    it("1:1의 notify 'mention'은 아무 아이콘도 노출하지 않는다", () => {
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'c1', stereo: 'dm', name: 'dm' })]}
                joinByChannel={new Map([['c1', { notify: 'mention' } as any]])}
                isLoading={false}
            />
        );

        expect(screen.queryByLabelText('channelList.mentionOnly')).not.toBeInTheDocument();
        expect(screen.queryByLabelText('channelList.muted')).not.toBeInTheDocument();
    });

    it('고정 + 알림꺼짐이 동시에 켜져 있으면 두 아이콘 모두 노출한다', () => {
        renderRow({
            pinnedChannelIds: new Set(['c1']),
            joinByChannel: new Map([['c1', { notify: 'none' } as any]]),
        });

        expect(screen.getByLabelText('channelList.pinned')).toBeInTheDocument();
        expect(screen.getByLabelText('channelList.muted')).toBeInTheDocument();
    });

    it('두 상태 아이콘은 제목 옆에 나란히 온다 (시각 옆이 아니라)', () => {
        renderRow({
            pinnedChannelIds: new Set(['c1']),
            joinByChannel: new Map([['c1', { notify: 'none' } as any]]),
        });

        const title = screen.getByTestId('row-title');
        expect(title).toContainElement(screen.getByLabelText('channelList.pinned'));
        expect(title).toContainElement(screen.getByLabelText('channelList.muted'));
        expect(screen.getByTestId('row-trailing')).not.toContainElement(screen.getByLabelText('channelList.pinned'));
    });
});

describe('ChannelList — 마지막 메시지 미리보기', () => {
    const renderRow = () =>
        render(<ChannelList channels={[makeChannel({ name: '개발방', ownerId: 'me' })]} sid="s1" isLoading={false} />);

    afterEach(() => {
        mockLastChat = null;
        mockLastChatByChannel = null;
    });

    it('평범한 마지막 메시지는 본문을 그대로 미리보기로 쓴다', () => {
        mockLastChat = { content: '안녕하세요', createdAt: 1 };
        renderRow();
        expect(screen.getByText('안녕하세요')).toBeInTheDocument();
    });

    it('인라인 백틱은 벗겨서 보여준다', () => {
        mockLastChat = { content: '배포는 `yarn deploy` 로', createdAt: 1 };
        renderRow();
        expect(screen.getByText('배포는 yarn deploy 로')).toBeInTheDocument();
    });

    it('Block Kit 본문은 한 줄 요약으로 접는다', () => {
        mockLastChat = {
            content: JSON.stringify({
                blocks: [
                    { type: 'header', text: { type: 'plain_text', text: '배포 실패' } },
                    { type: 'section', text: { type: 'mrkdwn', text: '*503* upstream timeout' } },
                ],
            }),
            createdAt: 1,
        };
        renderRow();
        expect(screen.getByText('배포 실패 503 upstream timeout')).toBeInTheDocument();
    });

    it('펜스 블록은 첫 줄만 보여준다', () => {
        mockLastChat = { content: '```ts\nconst x = 1;\nconst y = 2;\n```', createdAt: 1 };
        renderRow();
        expect(screen.getByText('const x = 1;')).toBeInTheDocument();
    });

    it('마지막 메시지가 tombstone이면 삭제 문구를 쓰고 원문을 노출하지 않는다', () => {
        mockLastChat = { content: '지워진 원문', createdAt: 1, hidden: true };
        renderRow();

        expect(screen.getByText('chat.room.deletedMessage')).toBeInTheDocument();
        expect(screen.queryByText('지워진 원문')).not.toBeInTheDocument();
    });

    it('tombstone이어도 그 행의 시각은 그대로 살아 있다', () => {
        mockLastChat = { content: '지워진 원문', createdAt: 1750000000000, hidden: true };
        renderRow();

        expect(screen.getByTestId('row-trailing').textContent).toMatch(/\d/);
    });
});

describe('ChannelList 생성 메뉴', () => {
    const renderMenu = (props: any) =>
        render(<ChannelList channels={[]} sid="site-1" isLoading={false} canCreate {...props} />);

    it('중계 + 미구독이면 1:1 대화와 그룹 방 만들기를 함께 보이고 그룹 쪽에 PRO 뱃지를 붙인다', () => {
        renderMenu({ isDefaultCloud: true, isPro: false, showOneOnOneCreate: true });

        expect(screen.getByText('channelList.createDirect')).toBeInTheDocument();
        expect(screen.getByText('channelList.createGroup')).toBeInTheDocument();
        expect(screen.getByTestId('tier-badge')).toHaveTextContent('pro');
    });

    it('중계 + 구독이면 그룹 방 만들기를 감춘다 — 그룹 방은 내 클라우드에서 만든다', () => {
        renderMenu({ isDefaultCloud: true, isPro: true, showOneOnOneCreate: true });

        expect(screen.getByText('channelList.createDirect')).toBeInTheDocument();
        expect(screen.queryByText('channelList.createGroup')).not.toBeInTheDocument();
    });

    it('중계의 그룹 방 만들기 탭은 호스트의 onCreateGroup으로 넘긴다', () => {
        const onCreateGroup = jest.fn();
        renderMenu({ isDefaultCloud: true, isPro: false, onCreateGroup });
        fireEvent.click(screen.getByText('channelList.createGroup'));

        expect(onCreateGroup).toHaveBeenCalledTimes(1);
    });

    it('클라우드에서도 요청받으면 1:1 대화를 보이고, 미구독이면 그룹 쪽에 뱃지가 붙는다', () => {
        renderMenu({ isDefaultCloud: false, isPro: false, showOneOnOneCreate: true });

        expect(screen.getByText('channelList.createDirect')).toBeInTheDocument();
        expect(screen.getByText('channelList.createGroup')).toBeInTheDocument();
        expect(screen.getByTestId('tier-badge')).toBeInTheDocument();
    });

    it('1:1 표시 조건은 그룹 업셀 규칙을 건드리지 않는다', () => {
        renderMenu({ isDefaultCloud: true, isPro: true, showOneOnOneCreate: false });

        expect(screen.queryByText('channelList.createDirect')).not.toBeInTheDocument();
        expect(screen.queryByText('channelList.createGroup')).not.toBeInTheDocument();
    });

    it('1:1 표시를 켜도 그룹 업셀 뱃지 규칙은 그대로다', () => {
        renderMenu({ isDefaultCloud: true, isPro: false, showOneOnOneCreate: true });

        expect(screen.getByTestId('tier-badge')).toHaveTextContent('pro');
    });

    it('runs onCreate straight from the ＋ and drops the popover entries', () => {
        const onCreate = jest.fn();
        renderMenu({ isDefaultCloud: false, isPro: true, onCreate, createLabel: 'cloudDm.start' });

        fireEvent.click(screen.getByRole('button', { name: 'cloudDm.start' }));

        expect(onCreate).toHaveBeenCalledTimes(1);
        expect(screen.queryByText('channelList.createGroup')).not.toBeInTheDocument();
        expect(screen.queryByText('channelList.createDirect')).not.toBeInTheDocument();
    });

    it('구독한 클라우드에선 뱃지 없이 그룹 방 만들기만 보인다', () => {
        renderMenu({ isDefaultCloud: false, isPro: true });

        expect(screen.getByText('channelList.createGroup')).toBeInTheDocument();
        expect(screen.queryByTestId('tier-badge')).not.toBeInTheDocument();
    });

    it('둘 다 아니면 생성 메뉴 자체가 없다', () => {
        renderMenu({ canCreate: false, isDefaultCloud: true, isPro: false, showOneOnOneCreate: false });

        expect(screen.queryByText('channelList.createDirect')).not.toBeInTheDocument();
        expect(screen.queryByText('channelList.createGroup')).not.toBeInTheDocument();
    });

    it('방을 못 만드는 멤버에게도 1:1만 남겨 메뉴를 연다', () => {
        renderMenu({ canCreate: false, isDefaultCloud: false, isPro: true, showOneOnOneCreate: true });

        expect(screen.getByText('channelList.createDirect')).toBeInTheDocument();
        expect(screen.queryByText('channelList.createGroup')).not.toBeInTheDocument();
    });

    it('초대받은 클라우드에서 그룹 생성이 새어 나오지 않는다', () => {
        renderMenu({ canCreate: false, isDefaultCloud: false, isPro: false, showOneOnOneCreate: true });

        expect(screen.queryByText('channelList.createGroup')).not.toBeInTheDocument();
        expect(screen.queryByTestId('tier-badge')).not.toBeInTheDocument();
    });
});

describe('ChannelList 빈 상태 / 로딩', () => {
    it('초대받은 플레이스에서 채널이 없으면 초대 안내와 플레이스 정보 링크를 보여준다', () => {
        const onOpenPlaceInfo = jest.fn();
        render(
            <ChannelList sid="s1" channels={[]} isLoading={false} isInvitedPlace onOpenPlaceInfo={onOpenPlaceInfo} />
        );

        expect(screen.getByText('channelList.emptyInvited')).toBeInTheDocument();
        expect(screen.queryByText('channelList.empty')).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('channelList.emptyInvitedPlaceInfo'));
        expect(onOpenPlaceInfo).toHaveBeenCalledTimes(1);
    });

    it('로딩 중에는 스켈레톤을 status로 알리고 개수는 감춘다', () => {
        const { container } = render(<ChannelList sid="s1" channels={[]} isLoading />);

        expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'channelList.loading');
        expect(container.querySelector('section')).toHaveAttribute('data-count', '');
        expect(screen.queryByText('channelList.empty')).not.toBeInTheDocument();
        expect(screen.queryByText('channelList.emptyInvited')).not.toBeInTheDocument();
    });

    it('로딩이 끝나면 실제 개수를 보여준다', () => {
        const { container } = render(<ChannelList sid="s1" channels={[makeChannel({ id: 'c1' })]} isLoading={false} />);

        expect(container.querySelector('section')).toHaveAttribute('data-count', '1');
    });
});

describe('ChannelList expanded state', () => {
    it('hands the host-held fold to the section', () => {
        const { container } = render(
            <ChannelList sid="s1" channels={[makeChannel({ id: 'c1' })]} isLoading={false} open={false} />
        );

        expect(container.querySelector('section')).toHaveAttribute('data-open', 'false');
    });

    it('reports a toggle back to the host', () => {
        const onOpenChange = jest.fn();
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'c1' })]}
                isLoading={false}
                open={false}
                onOpenChange={onOpenChange}
            />
        );

        fireEvent.click(screen.getByTestId('section-toggle'));

        expect(onOpenChange).toHaveBeenCalledWith(true);
    });

    it('leaves the section uncontrolled when the host passes nothing', () => {
        const { container } = render(<ChannelList sid="s1" channels={[makeChannel({ id: 'c1' })]} isLoading={false} />);

        expect(container.querySelector('section')).toHaveAttribute('data-open', '');
    });
});

describe('ChannelList — room-open trace', () => {
    it('begins a list room-open trace for the tapped row, before navigating', () => {
        roomOpenTrace.reset();
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'g1', name: 'general', ownerId: 'other' })]}
                isLoading={false}
            />
        );

        fireEvent.click(screen.getByText('general'));

        expect(roomOpenTrace.claim('g1')?.name).toBe('chat_room_open');
    });

    it("starts the room's fetch on the tap, with the trace already begun", () => {
        roomOpenTrace.reset();
        let traceAtFetch: unknown;
        mockPrefetchRoomFeed.mockClear().mockImplementation(async () => {
            traceAtFetch = roomOpenTrace.peek('g1');
        });
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'g1', name: 'general', ownerId: 'other' })]}
                isLoading={false}
            />
        );

        fireEvent.click(screen.getByText('general'));

        expect(mockPrefetchRoomFeed).toHaveBeenCalledWith('cloud-a', 'g1');
        expect(traceAtFetch).toBeDefined();
    });

    it("does not fetch somebody else's notes-to-self room on the tap", () => {
        mockPrefetchRoomFeed.mockClear();
        render(
            <ChannelList
                sid="s1"
                channels={[
                    makeChannel({
                        id: 'U:1000124',
                        name: 'old notes',
                        stereo: 'self',
                        ownerId: '1000124',
                        memberNo: 1,
                    }),
                ]}
                isLoading={false}
            />
        );

        fireEvent.click(screen.getByTestId('row-title'));

        expect(mockPrefetchRoomFeed).not.toHaveBeenCalled();
    });
});

describe('ChannelList — image message preview', () => {
    const renderWith = (lastChat: any) => {
        mockLastChat = lastChat;
        render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'p1', stereo: 'group', name: '사진방' })]}
                joinByChannel={new Map()}
                isLoading={false}
            />
        );
    };
    afterEach(() => {
        mockLastChat = null;
    });

    it('previews a single photo as a photo', () => {
        renderWith({ content: '', uploadIds: ['u1'], createdAtMs: 1 });
        expect(screen.getByText('chat.attach.preview')).toBeInTheDocument();
    });

    it('counts several photos from the list head', () => {
        renderWith({ content: '', uploadIds: ['u1', 'u2', 'u3'], createdAtMs: 1 });
        expect(screen.getByText('chat.attach.previewCount')).toBeInTheDocument();
    });

    it('keeps the text when the message has some', () => {
        renderWith({ content: '보냈어요', uploadIds: ['u1'], createdAtMs: 1 });
        expect(screen.getByText('보냈어요')).toBeInTheDocument();
        expect(screen.queryByText('chat.attach.preview')).not.toBeInTheDocument();
    });

    it('still says deleted for a deleted image message', () => {
        renderWith({ content: '', uploadIds: ['u1'], hidden: true, createdAtMs: 1 });
        expect(screen.getByText('chat.room.deletedMessage')).toBeInTheDocument();
    });

    const up = (stereo: string) => ({ id: `u-${stereo}`, status: 'stored', stereo });

    it.each([
        ['video', [up('video')], 'chat.attach.previewVideo'],
        ['videos', [up('video'), up('video')], 'chat.attach.previewVideoCount'],
        ['file', [up('file')], 'chat.attach.previewFile'],
        ['files', [up('file'), up('file')], 'chat.attach.previewFileCount'],
        ['photos from upload$$', [up('image'), up('image')], 'chat.attach.previewCount'],
        ['mixed kinds', [up('image'), up('video')], 'chat.attach.previewMixedCount'],
        ['a lone audio file', [up('audio')], 'chat.attach.previewMixedCount'],
    ])('names %s by kind', (_label, uploads, key) => {
        renderWith({ content: '', upload$$: uploads, createdAtMs: 1 });
        expect(screen.getByText(key)).toBeInTheDocument();
    });

    it('keeps the text over a file attachment too', () => {
        renderWith({ content: '계약서', upload$$: [up('file')], createdAtMs: 1 });
        expect(screen.getByText('계약서')).toBeInTheDocument();
        expect(screen.queryByText('chat.attach.previewFile')).not.toBeInTheDocument();
    });
});

describe('ChannelList swipe actions', () => {
    beforeEach(() => jest.clearAllMocks());

    const renderList = (channel: any, props: Record<string, unknown> = {}) =>
        render(<ChannelList channels={[makeChannel(channel)]} isLoading={false} sid="s1" {...(props as any)} />);

    it('offers pin on the right and mute + leave on the left for a room I joined', () => {
        renderList({ id: 'g1', ownerId: 'someone' }, { onTogglePin: jest.fn() });

        expect(screen.getByRole('button', { name: 'channelList.swipe.pin' })).toHaveAttribute('data-side', 'leading');
        expect(screen.getByRole('button', { name: 'channelList.swipe.mute' })).toHaveAttribute('data-side', 'trailing');
        expect(screen.getByRole('button', { name: 'channelList.swipe.leave' })).toHaveAttribute(
            'data-side',
            'trailing'
        );
        expect(screen.queryByRole('button', { name: 'channelList.swipe.delete' })).not.toBeInTheDocument();
    });

    it('offers delete instead of leave on a group room I own', () => {
        renderList({ id: 'g1', ownerId: 'me' });

        expect(screen.getByRole('button', { name: 'channelList.swipe.delete' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'channelList.swipe.leave' })).not.toBeInTheDocument();
    });

    it('offers leave on a 1:1 even when I opened it', () => {
        renderList({ id: 'd1', stereo: 'dm', ownerId: 'me', memberNo: 2 });

        expect(screen.getByRole('button', { name: 'channelList.swipe.leave' })).toBeInTheDocument();
    });

    it('gives my self chat a pin and nothing on the left', () => {
        renderList({ id: 'U:me', stereo: 'self', ownerId: 'me', memberNo: 1 }, { onTogglePin: jest.fn() });

        expect(screen.getByRole('button', { name: 'channelList.swipe.pin' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'channelList.swipe.mute' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'channelList.swipe.leave' })).not.toBeInTheDocument();
    });

    it('offers no pin on a self room that leads the list, while its 1:1s keep theirs', () => {
        render(
            <ChannelList
                channels={[
                    makeChannel({ id: 'U:me', stereo: 'self', ownerId: 'me', memberNo: 1 }),
                    makeChannel({ id: 'd1', stereo: 'dm', ownerId: 'me', memberNo: 2 }),
                ]}
                isLoading={false}
                sid="s1"
                leadsWithSelf
                onTogglePin={jest.fn()}
            />
        );

        expect(screen.getAllByRole('button', { name: 'channelList.swipe.pin' })).toHaveLength(1);
    });

    it('draws no pin glyph on a leading self room, even with a stored pin', () => {
        render(
            <ChannelList
                channels={[makeChannel({ id: 'U:me', stereo: 'self', ownerId: 'me', memberNo: 1 })]}
                isLoading={false}
                sid="s1"
                leadsWithSelf
                pinnedChannelIds={new Set(['U:me'])}
                onTogglePin={jest.fn()}
            />
        );

        expect(screen.queryByLabelText('channelList.pinned')).not.toBeInTheDocument();
    });

    it("gives someone else's self chat no actions at all", () => {
        renderList({ id: 'U:1000030', stereo: 'self', ownerId: '1000030', memberNo: 1 }, { onTogglePin: jest.fn() });

        expect(screen.getByTestId('swipe-row').querySelectorAll('button[data-side]')).toHaveLength(0);
    });

    it('offers no pin where the host stores no pins', () => {
        renderList({ id: 'g1' });

        expect(screen.queryByRole('button', { name: 'channelList.swipe.pin' })).not.toBeInTheDocument();
    });

    it('pins through the host and says so', () => {
        const onTogglePin = jest.fn();
        renderList({ id: 'g1' }, { onTogglePin });

        fireEvent.click(screen.getByRole('button', { name: 'channelList.swipe.pin' }));

        expect(onTogglePin).toHaveBeenCalledWith('g1');
        expect(mockToast).toHaveBeenCalledWith({ title: 'channelManage.pinned' });
    });

    it('offers unpin on a pinned room', () => {
        renderList({ id: 'g1' }, { onTogglePin: jest.fn(), pinnedChannelIds: new Set(['g1']) });

        fireEvent.click(screen.getByRole('button', { name: 'channelList.swipe.unpin' }));

        expect(mockToast).toHaveBeenCalledWith({ title: 'channelManage.unpinned' });
    });

    it('mutes through my join row', () => {
        renderList({ id: 'g1' }, { joinByChannel: new Map([['g1', { userId: 'me', notify: 'all' } as any]]) });

        fireEvent.click(screen.getByRole('button', { name: 'channelList.swipe.mute' }));

        expect(mockUpdateJoin).toHaveBeenCalledWith({ channelId: 'g1', userId: 'me', notify: 'none' });
    });

    it('unmutes a muted room', () => {
        renderList({ id: 'g1' }, { joinByChannel: new Map([['g1', { userId: 'me', notify: 'none' } as any]]) });

        fireEvent.click(screen.getByRole('button', { name: 'channelList.swipe.unmute' }));

        expect(mockUpdateJoin).toHaveBeenCalledWith({ channelId: 'g1', userId: 'me', notify: 'all' });
    });

    it('says so when a mute fails', async () => {
        mockUpdateJoin.mockRejectedValueOnce(new Error('offline'));
        renderList({ id: 'g1' });

        fireEvent.click(screen.getByRole('button', { name: 'channelList.swipe.mute' }));

        await waitFor(() =>
            expect(mockToast).toHaveBeenCalledWith({ title: 'chat.settings.notifyFailed', variant: 'destructive' })
        );
    });

    it('leaves only after the confirmation', async () => {
        renderList({ id: 'g1', ownerId: 'someone' });

        fireEvent.click(screen.getByRole('button', { name: 'channelList.swipe.leave' }));
        expect(mockLeaveChannel).not.toHaveBeenCalled();
        const dialog = screen.getByRole('alertdialog', { name: 'chat.settings.leaveDialog.title' });
        fireEvent.click(within(dialog).getByRole('button'));

        await waitFor(() => expect(mockLeaveChannel).toHaveBeenCalledWith({ channelId: 'g1' }));
        expect(mockDeleteChannel).not.toHaveBeenCalled();
        await waitFor(() => expect(mockToast).toHaveBeenCalledWith({ title: 'chat.settings.leftRoomToast' }));
        await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    });

    it('holds the row open while the leave waits for confirmation and lets it go on cancel', () => {
        renderList({ id: 'g1', ownerId: 'someone' });
        const row = screen.getByTestId('swipe-row');

        fireEvent.click(screen.getByRole('button', { name: 'channelList.swipe.leave' }));
        expect(row).toHaveAttribute('data-held', 'true');

        fireEvent.click(screen.getByTestId('dialog-dismiss'));

        expect(row).toHaveAttribute('data-held', 'false');
        expect(row).toHaveAttribute('data-dismissed', 'false');
        expect(mockLeaveChannel).not.toHaveBeenCalled();
    });

    it('slides a left room out, keeping it drawn after the data drops it until it has gone', async () => {
        const channel = makeChannel({ id: 'g1', ownerId: 'someone' });
        const other = makeChannel({ id: 'g2', ownerId: 'someone' });
        const { rerender } = render(<ChannelList channels={[channel, other]} isLoading={false} sid="s1" />);

        fireEvent.click(screen.getAllByRole('button', { name: 'channelList.swipe.leave' })[0]);
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button'));
        await waitFor(() => expect(screen.getAllByTestId('swipe-row')[0]).toHaveAttribute('data-dismissed', 'true'));

        rerender(<ChannelList channels={[other]} isLoading={false} sid="s1" />);
        expect(screen.getAllByTestId('swipe-row')).toHaveLength(2);

        fireEvent.animationEnd(screen.getAllByTestId('swipe-row')[0]);

        expect(screen.getAllByTestId('swipe-row')).toHaveLength(1);
        expect(screen.getByTestId('swipe-row')).toHaveAttribute('data-dismissed', 'false');
    });

    it('keeps a left room open and in place while the cache drops it before the server answers', async () => {
        let answer: () => void = () => undefined;
        mockLeaveChannel.mockImplementationOnce(() => new Promise<void>(resolve => (answer = resolve)));
        const channel = makeChannel({ id: 'g1', ownerId: 'someone' });
        const other = makeChannel({ id: 'g2', ownerId: 'someone' });
        const { rerender } = render(<ChannelList channels={[channel, other]} isLoading={false} sid="s1" />);

        fireEvent.click(screen.getAllByRole('button', { name: 'channelList.swipe.leave' })[0]);
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button'));
        await waitFor(() => expect(mockLeaveChannel).toHaveBeenCalled());
        rerender(<ChannelList channels={[other]} isLoading={false} sid="s1" />);

        const rows = screen.getAllByTestId('swipe-row');
        expect(rows).toHaveLength(2);
        expect(rows[0]).toHaveAttribute('data-held', 'true');
        expect(rows[0]).toHaveAttribute('data-dismissed', 'false');

        await act(async () => answer());

        await waitFor(() => expect(screen.getAllByTestId('swipe-row')[0]).toHaveAttribute('data-dismissed', 'true'));
        fireEvent.animationEnd(screen.getAllByTestId('swipe-row')[0]);
        expect(screen.getAllByTestId('swipe-row')).toHaveLength(1);
    });

    it('lets the row go and keeps it when leaving fails', async () => {
        mockLeaveChannel.mockRejectedValueOnce(new Error('offline'));
        renderList({ id: 'g1', ownerId: 'someone' });

        fireEvent.click(screen.getByRole('button', { name: 'channelList.swipe.leave' }));
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button'));

        await waitFor(() => expect(screen.getByTestId('swipe-row')).toHaveAttribute('data-held', 'false'));
        expect(screen.getByTestId('swipe-row')).toHaveAttribute('data-dismissed', 'false');
    });

    it('draws the glyph of what each action will do for a pinned, muted room', () => {
        render(
            <ChannelList
                channels={[makeChannel({ id: 'g1', ownerId: 'someone' })]}
                joinByChannel={new Map([['g1', { notify: 'none' } as never]])}
                pinnedChannelIds={new Set(['g1'])}
                onTogglePin={jest.fn()}
                isLoading={false}
                sid="s1"
            />
        );

        expect(screen.getByRole('button', { name: 'channelList.swipe.unpin' }).querySelector('i')).toHaveAttribute(
            'data-glyph',
            'unpin'
        );
        expect(screen.getByRole('button', { name: 'channelList.swipe.unmute' }).querySelector('i')).toHaveAttribute(
            'data-glyph',
            'bell'
        );
        expect(screen.getByRole('button', { name: 'channelList.swipe.leave' }).querySelector('i')).toHaveAttribute(
            'data-glyph',
            'leave'
        );
    });

    it("asks with the 1:1's own copy before leaving a 1:1", () => {
        renderList({ id: 'd1', stereo: 'dm', memberNo: 2 });

        fireEvent.click(screen.getByRole('button', { name: 'channelList.swipe.leave' }));

        expect(screen.getByRole('alertdialog', { name: 'chat.settings.dmLeaveDialog.title' })).toBeInTheDocument();
    });

    it('deletes an owned group after the confirmation', async () => {
        renderList({ id: 'g1', ownerId: 'me' });

        fireEvent.click(screen.getByRole('button', { name: 'channelList.swipe.delete' }));
        const dialog = screen.getByRole('alertdialog', { name: 'chat.settings.deleteDialog.title' });
        fireEvent.click(within(dialog).getByRole('button'));

        await waitFor(() => expect(mockDeleteChannel).toHaveBeenCalledWith({ channelId: 'g1' }));
        await waitFor(() => expect(mockToast).toHaveBeenCalledWith({ title: 'chat.settings.deletedRoom' }));
    });

    it('keeps the delete copy on the confirmation while it closes', async () => {
        renderList({ id: 'g1', ownerId: 'me' });

        fireEvent.click(screen.getByRole('button', { name: 'channelList.swipe.delete' }));
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button'));

        await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
        expect(
            screen.getByRole('button', { hidden: true, name: 'chat.settings.deleteDialog.confirm' })
        ).toBeInTheDocument();
    });

    it('says so when leaving fails, and closes the confirmation', async () => {
        mockLeaveChannel.mockRejectedValueOnce(new Error('offline'));
        renderList({ id: 'g1', ownerId: 'someone' });

        fireEvent.click(screen.getByRole('button', { name: 'channelList.swipe.leave' }));
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button'));

        await waitFor(() =>
            expect(mockToast).toHaveBeenCalledWith({ title: 'chat.settings.leaveFailed', variant: 'destructive' })
        );
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
});

describe('ChannelList unread divergence report', () => {
    it("reports the cursor the count was drawn from, the channel's $join when it is further along", async () => {
        const { divergenceReporter } = jest.requireMock('../../../runtime/logging/divergenceReporter');
        const { readMarkRegistry } = jest.requireActual('../../../runtime/logging/readMarkRegistry');
        readMarkRegistry.reset();
        readMarkRegistry.record('g9', 12);

        render(
            <ChannelList
                sid="s1"
                channels={[
                    makeChannel({ id: 'g9', name: 'general', chatNo: 12, metaNo: 0, $join: { chatNo: 12, metaNo: 0 } }),
                ]}
                joinByChannel={new Map([['g9', { channelId: 'g9', chatNo: 4 } as never]])}
                isLoading={false}
            />
        );

        expect(divergenceReporter.unread).toHaveBeenCalledWith(
            expect.objectContaining({ channelId: 'g9', cursorChatNo: 12, drawn: 0, hasReadMetaNo: true })
        );
        readMarkRegistry.reset();
    });
});

describe('ChannelList — a last message that mentions me', () => {
    afterEach(() => {
        mockLastChat = null;
    });

    const renderRoom = (lastChat: any, unread = true) => {
        mockLastChat = {
            id: 'm1',
            channelId: 'r1',
            content: 'look at this',
            ownerId: 'peer',
            createdAt: 1,
            ...lastChat,
        };
        return render(
            <ChannelList
                sid="s1"
                channels={[makeChannel({ id: 'r1', stereo: 'group', name: 'Room', chatNo: 10, metaNo: 0 })]}
                joinByChannel={
                    new Map([['r1', { channelId: 'r1', userId: 'cloud-me', chatNo: unread ? 2 : 10 } as never]])
                }
                isLoading={false}
            />
        );
    };

    it('marks the line when the record names my id in the room', () => {
        renderRoom({ mention$: { userIds: ['cloud-me'] } });

        expect(screen.getByText('channelList.mentionedMe')).toBeInTheDocument();
    });

    it('marks it for a message calling everyone', () => {
        renderRoom({ mention$: { all: true } });

        expect(screen.getByText('channelList.mentionedMe')).toBeInTheDocument();
    });

    it('does not mark a record naming someone else, my own message, a read room, or the text alone', () => {
        const cases = [
            () => renderRoom({ mention$: { userIds: ['peer-2'] } }),
            () => renderRoom({ ownerId: 'cloud-me', mention$: { all: true } }),
            () => renderRoom({ mention$: { userIds: ['cloud-me'] } }, false),
            () => renderRoom({ content: '@me look' }),
        ];
        for (const draw of cases) {
            const { unmount } = draw();
            expect(screen.queryByText('channelList.mentionedMe')).not.toBeInTheDocument();
            unmount();
        }
    });
});

describe('ChannelList — a room with a draft', () => {
    const renderRoom = () =>
        render(
            <ChannelList
                channels={[makeChannel({ id: 'd1', stereo: 'group', name: 'Drafts' })]}
                sid="s1"
                joinByChannel={new Map()}
                isLoading={false}
            />
        );
    const label = () => screen.queryByRole('img', { name: 'channelList.draft' });
    const pdf = (name: string) => ({ id: name, source: new File(['x'], name, { type: 'application/pdf' }) });

    beforeEach(() => {
        mockLastChat = { content: 'the last message', createdAtMs: 1 };
        useComposerDraftStore.setState({ texts: {}, held: {} });
    });
    afterEach(() => {
        mockLastChat = null;
        useComposerDraftStore.setState({ texts: {}, held: {} });
    });

    it('shows the last message while the room has no draft', () => {
        renderRoom();

        expect(screen.getByText('the last message')).toBeInTheDocument();
        expect(label()).not.toBeInTheDocument();
    });

    it('shows the draft on one line behind the draft pencil instead of the last message', () => {
        useComposerDraftStore.getState().setText('d1', 'half\n  a thought');
        renderRoom();

        expect(label()).toBeInTheDocument();
        expect(screen.getByText('half a thought')).toBeInTheDocument();
        expect(screen.queryByText('the last message')).not.toBeInTheDocument();
    });

    it('names the waiting file when only a file was left, and counts several', () => {
        useComposerDraftStore.getState().setHeld('d1', [pdf('plan.pdf')]);
        const { unmount } = renderRoom();
        expect(label()).toBeInTheDocument();
        expect(screen.getByText('plan.pdf')).toBeInTheDocument();
        unmount();

        useComposerDraftStore.getState().setHeld('d1', [pdf('a.pdf'), pdf('b.pdf')]);
        renderRoom();
        expect(screen.getByText('chat.attach.previewFileCount')).toBeInTheDocument();
    });

    it('ignores a blank draft and a thread’s draft in the same room', () => {
        useComposerDraftStore.getState().setText('d1', '   ');
        useComposerDraftStore.getState().setText('d1#7', 'a reply');
        renderRoom();

        expect(label()).not.toBeInTheDocument();
        expect(screen.getByText('the last message')).toBeInTheDocument();
    });

    it('goes back to the last message once the draft is cleared', () => {
        useComposerDraftStore.getState().setText('d1', 'half a thought');
        renderRoom();
        expect(label()).toBeInTheDocument();

        act(() => useComposerDraftStore.getState().clear('d1'));

        expect(label()).not.toBeInTheDocument();
        expect(screen.getByText('the last message')).toBeInTheDocument();
    });
});

describe('ChannelList — sender and thread marks', () => {
    afterEach(() => {
        mockLastChat = null;
        mockLastChatSenders.clear();
    });

    it('passes the resolved sender into a group row line', () => {
        mockLastChat = { content: 'hello', createdAtMs: 1 };
        mockLastChatSenders.set('g1', 'Raine');
        render(
            <ChannelList
                channels={[makeChannel({ id: 'g1', stereo: 'public', name: 'general' })]}
                joinByChannel={new Map()}
                isLoading={false}
                sid="S1"
            />
        );

        expect(screen.getByText('chat.preview.sender')).toBeInTheDocument();
        expect(screen.queryByText('hello')).not.toBeInTheDocument();
    });

    it('prints the line alone when no sender resolved', () => {
        mockLastChat = { content: 'hello', createdAtMs: 1 };
        render(
            <ChannelList
                channels={[makeChannel({ id: 'g1', stereo: 'public', name: 'general' })]}
                joinByChannel={new Map()}
                isLoading={false}
                sid="S1"
            />
        );

        expect(screen.getByText('hello')).toBeInTheDocument();
    });

    it('marks a thread reply', () => {
        mockLastChat = { content: 'reply', parentId: 'g1:3', createdAtMs: 1 };
        render(
            <ChannelList
                channels={[makeChannel({ id: 'g1', stereo: 'public', name: 'general' })]}
                joinByChannel={new Map()}
                isLoading={false}
                sid="S1"
            />
        );

        expect(screen.getByText('chat.preview.thread')).toBeInTheDocument();
    });
});

describe('ChannelList — bare list and inbox activity', () => {
    afterEach(() => useNotificationStore.setState({ items: {} }));

    it('draws rows without a section heading when bare', () => {
        const { container } = render(
            <ChannelList sid="s1" channels={[makeChannel({ id: 'c1', name: 'Trip' })]} isLoading={false} bare />
        );

        expect(container.querySelector('section')).toBeNull();
        expect(screen.getByText('Trip')).toBeInTheDocument();
    });

    it("counts a row's unread mentions and thread replies from this cloud's inbox only", () => {
        const item = (over: Partial<NotificationItem>): NotificationItem => ({
            id: over.id ?? 'x',
            cloudId: 'cloud-a',
            channelId: 'c1',
            kind: 'mention',
            ownerName: 'Sis',
            content: 'hi',
            createdAt: 1,
            read: false,
            ...over,
        });
        useNotificationStore.setState({
            items: {
                a: item({ id: 'a', kind: 'mention' }),
                b: item({ id: 'b', kind: 'threadMention' }),
                c: item({ id: 'c', kind: 'replyToMine' }),
                d: item({ id: 'd', kind: 'mention', read: true }),
                e: item({ id: 'e', kind: 'mention', cloudId: 'cloud-b' }),
            },
        });

        render(<ChannelList sid="s1" channels={[makeChannel({ id: 'c1', name: 'Trip' })]} isLoading={false} bare />);

        expect(screen.getByTestId('activity-mention')).toHaveTextContent('2');
        expect(screen.getByTestId('activity-thread')).toHaveTextContent('1');
    });
});
