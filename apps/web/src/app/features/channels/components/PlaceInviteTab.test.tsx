import '@testing-library/jest-dom';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { DomainProfile } from '@chatic/runtime-react';

const navigate = jest.fn();
const toast = jest.fn();
const inviteChannel = jest.fn();
const cacheRead = jest.fn();

let mockCandidateIds: string[] = [];
let mockIsLoading = false;
let mockProfiles: Array<[string, Partial<DomainProfile>]> = [];
let mockUsers: Array<{ id: string; name?: string }> = [];
let mockMemberById = new Map<string, { id: string; name?: string; thumbnail?: string }>();
let mockFromPlaceList = false;
const useChannelProfiles = jest.fn((_sid: string | null, _ids: string[], _interval?: number) => ({
    profileMap: new Map(mockProfiles),
}));

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: any) => (o && 'count' in o ? `${k}:${o.count}` : k) }),
}));
jest.mock('@chatic/logger', () => ({
    logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => navigate,
}));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
const repositories = { user: { cacheRead } };
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: {
            useRuntimeRepositories: () => repositories,
        },
        avatar: {
            useAvatarImages: (avatars: { kind: string; src?: string }[]) => ({
                srcs: avatars.map(avatar => avatar?.src),
                reject: () => undefined,
            }),
        },
    })
);
jest.mock('../hooks', () => ({
    LIST_PROFILE_SYNC_INTERVAL_MS: 60_000,
    useChannelMutations: () => ({ inviteChannel }),
    useInviteCandidates: () => ({
        candidateIds: mockCandidateIds,
        memberById: mockMemberById,
        fromPlaceList: mockFromPlaceList,
        isLoading: mockIsLoading,
    }),
    useChannelProfiles: (sid: string | null, ids: string[], interval?: number) =>
        useChannelProfiles(sid, ids, interval),
    useUserRecords: jest.requireActual('../hooks/useUserRecords').useUserRecords,
}));
jest.mock('@chatic/design-system-components-mobile', () => ({
    SearchInput: ({ value, onChange }: any) => (
        <input aria-label="search" value={value} onChange={e => onChange(e.target.value)} />
    ),
    FloatingButton: ({ label, onClick, loading, disabled }: any) => (
        <button data-testid="cta" disabled={disabled || loading} onClick={onClick}>
            {label}
        </button>
    ),
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    SelectableUserItem: ({ name, avatarSrc, checked, onToggle, disabled }: any) => (
        <button
            data-testid={`cand-${name}`}
            data-avatar={avatarSrc ?? ''}
            disabled={disabled}
            onClick={() => onToggle?.(!checked)}
        >
            {name}
        </button>
    ),
    SelectedAvatarRow: ({ items }: any) => <div data-testid="selected-row">{items.length}</div>,
}));

import { PlaceInviteTab } from './PlaceInviteTab';

const setup = () => render(<PlaceInviteTab channelId="ch1" sid="site-1" maxSelection={100} />);

beforeEach(() => {
    jest.clearAllMocks();
    mockCandidateIds = ['u1', 'u2'];
    mockIsLoading = false;
    mockProfiles = [['u1', { nick: '아리' }]];
    mockUsers = [{ id: 'u2', name: '***5678' }];
    mockMemberById = new Map();
    mockFromPlaceList = false;
    inviteChannel.mockResolvedValue({});
    cacheRead.mockImplementation((id: string) => Promise.resolve(mockUsers.find(user => user.id === id) ?? null));
});

describe('PlaceInviteTab — 표시', () => {
    it('플레이스 프로필 닉으로 그린다', () => {
        setup();

        expect(screen.getByTestId('cand-아리')).toBeInTheDocument();
    });

    it('프로필이 없으면 유저 레코드 name으로 떨어진다', async () => {
        setup();

        expect(await screen.findByTestId('cand-***5678')).toBeInTheDocument();
    });

    it('둘 다 없으면 id가 아니라 라벨로 떨어진다', () => {
        mockProfiles = [];
        mockUsers = [];
        setup();

        expect(screen.getAllByTestId('cand-chat.unknownUser')).toHaveLength(2);
        expect(screen.queryByTestId('cand-u1')).not.toBeInTheDocument();
    });

    it('유저 레코드 name이 자기 id면 라벨로 떨어진다', async () => {
        mockProfiles = [];
        mockUsers = [{ id: 'u2', name: 'u2' }];
        setup();

        await waitFor(() => expect(cacheRead).toHaveBeenCalledWith('u2'));
        expect(screen.queryByTestId('cand-u2')).not.toBeInTheDocument();
        expect(screen.getAllByTestId('cand-chat.unknownUser')).toHaveLength(2);
    });

    it('프로필 사진을 아바타로 넘긴다', () => {
        mockProfiles = [['u1', { nick: '아리', thumbnail: 'data:image/png;base64,AAA' }]];
        setup();

        expect(screen.getByTestId('cand-아리')).toHaveAttribute('data-avatar', 'data:image/png;base64,AAA');
    });

    it('닉이 공백뿐이면 다음 폴백으로 내려간다', async () => {
        mockProfiles = [['u2', { nick: '   ' }]];
        setup();

        expect(await screen.findByTestId('cand-***5678')).toBeInTheDocument();
    });
});

describe('PlaceInviteTab — members from the place list', () => {
    it('registers no per-person profile targets for a pool from the place list', () => {
        mockFromPlaceList = true;
        setup();

        expect(useChannelProfiles).toHaveBeenCalledWith('site-1', [], expect.any(Number));
    });

    it('still registers them for the fallback pool', () => {
        setup();

        expect(useChannelProfiles).toHaveBeenCalledWith('site-1', ['u1', 'u2'], expect.any(Number));
    });

    it("names a member the user cache has never seen by the place list's row", async () => {
        mockProfiles = [];
        mockUsers = [];
        mockCandidateIds = ['u9'];
        mockMemberById = new Map([['u9', { id: 'u9', name: 'Placeonly' }]]);
        setup();

        expect(await screen.findByTestId('cand-Placeonly')).toBeInTheDocument();
    });

    it("keeps the cached row ahead of the list's row where both exist", async () => {
        mockProfiles = [];
        mockMemberById = new Map([['u2', { id: 'u2', name: 'From the list' }]]);
        setup();

        expect(await screen.findByTestId('cand-***5678')).toBeInTheDocument();
        expect(screen.queryByTestId('cand-From the list')).not.toBeInTheDocument();
    });

    it("falls back to the user's own picture from the list when the place profile has none", () => {
        mockProfiles = [['u1', { nick: '아리' }]];
        mockMemberById = new Map([['u1', { id: 'u1', thumbnail: 'data:image/png;base64,BBB' }]]);
        setup();

        expect(screen.getByTestId('cand-아리')).toHaveAttribute('data-avatar', 'data:image/png;base64,BBB');
    });

    it("prefers the place profile's picture over the list's", () => {
        mockProfiles = [['u1', { nick: '아리', thumbnail: 'data:image/png;base64,AAA' }]];
        mockMemberById = new Map([['u1', { id: 'u1', thumbnail: 'data:image/png;base64,BBB' }]]);
        setup();

        expect(screen.getByTestId('cand-아리')).toHaveAttribute('data-avatar', 'data:image/png;base64,AAA');
    });
});

describe('PlaceInviteTab — 선택과 검색', () => {
    it('고르면 선택 행에 쌓이고 완료가 켜진다', () => {
        setup();
        expect(screen.getByTestId('cta')).toBeDisabled();

        fireEvent.click(screen.getByTestId('cand-아리'));

        expect(screen.getByTestId('selected-row')).toHaveTextContent('1');
        expect(screen.getByTestId('cta')).toBeEnabled();
    });

    it('상한을 넘기면 토스트만 띄우고 선택하지 않는다', async () => {
        render(<PlaceInviteTab channelId="ch1" sid="site-1" maxSelection={1} />);
        fireEvent.click(screen.getByTestId('cand-아리'));
        fireEvent.click(await screen.findByTestId('cand-***5678'));

        expect(screen.getByTestId('selected-row')).toHaveTextContent('1');
        expect(toast).toHaveBeenCalled();
    });

    it('검색은 닉으로 필터한다', async () => {
        setup();
        await screen.findByTestId('cand-***5678');

        fireEvent.change(screen.getByLabelText('search'), { target: { value: '아리' } });

        expect(screen.getByTestId('cand-아리')).toBeInTheDocument();
        expect(screen.queryByTestId('cand-***5678')).not.toBeInTheDocument();
    });

    it('검색은 userId로도 필터한다', async () => {
        setup();
        await screen.findByTestId('cand-***5678');

        fireEvent.change(screen.getByLabelText('search'), { target: { value: 'u2' } });

        expect(screen.getByTestId('cand-***5678')).toBeInTheDocument();
        expect(screen.queryByTestId('cand-아리')).not.toBeInTheDocument();
    });

    it('고른 사람은 검색어와 무관하게 위에 남는다', () => {
        setup();
        fireEvent.click(screen.getByTestId('cand-아리'));

        fireEvent.change(screen.getByLabelText('search'), { target: { value: 'u2' } });

        expect(screen.getByTestId('cand-아리')).toBeInTheDocument();
    });

    it('검색 결과가 없으면 안내를 띄운다', () => {
        setup();

        fireEvent.change(screen.getByLabelText('search'), { target: { value: 'zzz' } });

        expect(screen.getByText('inviteFriends.noSearchResults')).toBeInTheDocument();
    });
});

describe('PlaceInviteTab — 확정', () => {
    it('고른 전원을 한 번의 inviteChannel로 넣는다', async () => {
        setup();
        fireEvent.click(screen.getByTestId('cand-아리'));
        fireEvent.click(await screen.findByTestId('cand-***5678'));
        fireEvent.click(screen.getByTestId('cta'));

        await waitFor(() => expect(inviteChannel).toHaveBeenCalledTimes(1));
        expect(inviteChannel).toHaveBeenCalledWith({ channelId: 'ch1', userIds: ['u1', 'u2'] });
    });

    it('성공하면 토스트를 띄우고 이전 화면으로 돌아간다', async () => {
        setup();
        fireEvent.click(screen.getByTestId('cand-아리'));
        fireEvent.click(screen.getByTestId('cta'));

        await waitFor(() => expect(navigate).toHaveBeenCalledWith(-1));
        expect(toast).toHaveBeenCalledWith({ title: 'inviteFriends.placeSuccess:1' });
    });

    it('실패하면 화면을 떠나지 않고 에러 토스트를 띄운다', async () => {
        inviteChannel.mockRejectedValue(new Error('denied'));
        setup();
        fireEvent.click(screen.getByTestId('cand-아리'));
        fireEvent.click(screen.getByTestId('cta'));

        await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: 'denied', variant: 'destructive' }));
        expect(navigate).not.toHaveBeenCalled();
    });
});

describe('PlaceInviteTab — 후보 없음', () => {
    it('후보가 0이면 안내와 연락처 탭 유도를 띄운다', () => {
        mockCandidateIds = [];
        setup();

        expect(screen.getByText('inviteFriends.noPlaceCandidates')).toBeInTheDocument();
        expect(screen.getByText('inviteFriends.noPlaceCandidatesHint')).toBeInTheDocument();
        expect(screen.queryByTestId('cta')).not.toBeInTheDocument();
    });

    it('로딩 중에는 후보 없음 안내를 띄우지 않는다', () => {
        mockCandidateIds = [];
        mockIsLoading = true;
        setup();

        expect(screen.queryByText('inviteFriends.noPlaceCandidates')).not.toBeInTheDocument();
    });
});

describe('PlaceInviteTab — 로딩 중', () => {
    it('로딩 중 빈 목록에 검색 결과 없음 문구를 그리지 않는다', () => {
        mockCandidateIds = [];
        mockIsLoading = true;
        setup();

        expect(screen.queryByText('inviteFriends.noSearchResults')).not.toBeInTheDocument();
    });

    it('검색어가 없으면 결과 없음 문구도 그리지 않는다', () => {
        setup();

        expect(screen.queryByText('inviteFriends.noSearchResults')).not.toBeInTheDocument();
    });
});
