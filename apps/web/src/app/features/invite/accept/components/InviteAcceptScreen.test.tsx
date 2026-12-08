import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { InviteAcceptScreen, type InviteAcceptScreenProps } from './InviteAcceptScreen';
import type { InviteCountdown } from '@chatic/design-system-components';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => {
            const copy: Record<string, string> = {
                'inviteAccept.target.group': '그룹 대화',
                'inviteAccept.target.oneToOne': '1:1 대화',
                'inviteAccept.title': 'DoU에 당신을 초대했어요',
                'inviteAccept.invitedBy': '님이 DoU에 당신을 초대했어요',
                'inviteAccept.description': '초대 수락하고 대화를 시작해 보세요.',
                'inviteAccept.decline': '거절',
                'inviteAccept.accept': '수락',
                'inviteAccept.acceptWithoutSignIn': '로그인 없이 수락',
                'inviteAccept.signInFirst.title': '로그인하고 수락하면 다른 기기에서도 이 대화방이 보여요',
                'inviteAccept.pairedSession.title':
                    '다른 기기로 로그인 중이에요. 이 초대를 받으려면 먼저 로그아웃해 주세요',
                'auth.logout': '로그아웃',
                'inviteAccept.close': '닫기',
                'inviteAccept.expiry.label': '초대 링크 유효시간',
            };
            if (key === 'inviteAccept.target.roomFriends') return `방 친구 ${opts?.count}`;
            if (key === 'inviteAccept.expiry.remaining') return `${opts?.time} 남음`;
            if (key === 'inviteAccept.expiry.hours') return `${opts?.n}시간`;
            if (key === 'inviteAccept.expiry.minutes') return `${opts?.n}분`;
            return copy[key] ?? key;
        },
    }),
}));

const COUNTDOWN: InviteCountdown = {
    days: 0,
    hours: 1,
    minutes: 2,
    seconds: 3,
    isExpired: false,
    isImminent: false,
};

const setup = (over: Partial<InviteAcceptScreenProps> = {}) =>
    render(
        <InviteAcceptScreen
            inviterName="Sunny"
            countdown={COUNTDOWN}
            isAccepting={false}
            onAccept={jest.fn()}
            onClose={jest.fn()}
            {...over}
        />
    );

describe('InviteAcceptScreen — group / 1:1 variants', () => {
    it('shows the place card and the group caption for a group invite', () => {
        setup({ targetKind: 'group', placeName: '레몬클라우드', placeIntro: '함께 일하는 공간' });

        expect(screen.getByTestId('invite-place-card')).toBeTruthy();
        expect(screen.getByText('레몬클라우드')).toBeTruthy();
        expect(screen.getByText('함께 일하는 공간')).toBeTruthy();
        expect(screen.getByText('그룹 대화')).toBeTruthy();
    });

    it('treats an omitted targetKind as a group invite', () => {
        setup({ placeName: '레몬클라우드' });

        expect(screen.getByTestId('invite-place-card')).toBeTruthy();
        expect(screen.getByText('그룹 대화')).toBeTruthy();
    });

    it('shows the place card for a 1:1 invite too', () => {
        setup({ targetKind: 'oneToOne', placeName: '레몬클라우드', placeIntro: '함께 일하는 공간' });

        expect(screen.getByTestId('invite-place-card')).toBeTruthy();
        expect(screen.getByText('1:1 대화')).toBeTruthy();
    });

    it('folds the place card away for a 1:1 invite with no place data', () => {
        setup({ targetKind: 'oneToOne' });

        expect(screen.queryByTestId('invite-place-card')).toBeNull();
    });

    it('folds the place card away for a group invite with nothing to show', () => {
        setup({ targetKind: 'group' });

        expect(screen.queryByTestId('invite-place-card')).toBeNull();
        expect(screen.getByText('그룹 대화')).toBeTruthy();
    });

    it('shows the place card for a group invite carrying only an intro', () => {
        setup({ targetKind: 'group', placeIntro: '함께 일하는 공간' });

        expect(screen.getByTestId('invite-place-card')).toBeTruthy();
        expect(screen.getByText('함께 일하는 공간')).toBeTruthy();
    });

    it('shows the room-friends chip only once a member count arrives', () => {
        const { rerender } = setup({ targetKind: 'group', placeName: 'P' });
        expect(screen.queryByText(/방 친구/)).toBeNull();

        rerender(
            <InviteAcceptScreen
                inviterName="Sunny"
                placeName="P"
                targetKind="group"
                memberCount={20}
                countdown={COUNTDOWN}
                isAccepting={false}
                onAccept={jest.fn()}
                onClose={jest.fn()}
            />
        );
        expect(screen.getByText('방 친구 20')).toBeTruthy();
    });

    it('draws no room card for a place invite, which joins no room', () => {
        setup({ targetKind: 'place', placeName: '레몬클라우드', targetName: 'Ignored', memberCount: 20 });

        expect(screen.getByTestId('invite-place-card')).toBeTruthy();
        expect(screen.queryByTestId('invite-target-card')).toBeNull();
        expect(screen.queryByText('그룹 대화')).toBeNull();
        expect(screen.queryByText(/방 친구/)).toBeNull();
        expect(screen.queryByText('Ignored')).toBeNull();
    });

    it('names the room on the card when the invite carries a name', () => {
        setup({ targetKind: 'group', targetName: '독서 모임' });

        expect(screen.getByTestId('invite-target-card')).toBeTruthy();
        expect(screen.getByText('독서 모임')).toBeTruthy();
        expect(screen.getByText('그룹 대화')).toBeTruthy();
    });

    it('draws only the caption on the card when there is no name, and never "You"', () => {
        setup({ targetKind: 'oneToOne' });

        expect(screen.getByText('1:1 대화')).toBeTruthy();
        expect(screen.queryByText('You')).toBeNull();
    });
});

describe('InviteAcceptScreen — shared chrome', () => {
    it('renders the inviter name inside the heading', () => {
        setup({ inviterName: 'Sunny' });
        expect(screen.getByText('Sunny')).toBeTruthy();
    });

    it('falls back to the nameless heading when no inviter name is given', () => {
        setup({ inviterName: undefined });

        expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('DoU에 당신을 초대했어요');
        expect(screen.queryByText('Sunny')).toBeNull();
    });

    it('국제/장문 이름이 넘치지 않도록 heading이 break-keep과 anywhere를 함께 건다', () => {
        setup({ inviterName: '아주아주아주긴이름을가진사용자님' });

        const heading = screen.getByRole('heading', { level: 1 });
        expect(heading.className).toContain('break-keep');
        expect(heading.className).toContain('[overflow-wrap:anywhere]');
    });

    it('hides the validity card when there is no countdown', () => {
        setup({ countdown: null });
        expect(screen.queryByText('초대 링크 유효시간')).toBeNull();
    });

    it('renders the validity card from the countdown alone', () => {
        setup();
        expect(screen.getByText('1시간 2분 남음')).toBeTruthy();
    });

    it('routes decline to onDecline when given, and to onClose otherwise', async () => {
        const onDecline = jest.fn();
        const onClose = jest.fn();
        setup({ onDecline, onClose });

        await userEvent.click(screen.getByText('거절'));
        expect(onDecline).toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('opens without any backdrop-filter layer', () => {
        const { container } = setup({ targetKind: 'group', placeName: '레몬클라우드' });

        expect(container.querySelector('[class*="backdrop-blur"]')).toBeNull();
    });
});

describe('InviteAcceptScreen — sign in first (S7)', () => {
    it('puts the sign-in options above the buttons and renames accept', async () => {
        const onAccept = jest.fn();
        setup({ onAccept, signIn: <button type="button">Google로 로그인</button> });

        expect(screen.getByText('로그인하고 수락하면 다른 기기에서도 이 대화방이 보여요')).toBeTruthy();
        expect(screen.getByText('Google로 로그인')).toBeTruthy();
        expect(screen.queryByText('수락')).toBeNull();
        await userEvent.click(screen.getByText('로그인 없이 수락'));
        expect(onAccept).toHaveBeenCalled();
    });

    it('shows the plain accept without the sign-in block', () => {
        setup();

        expect(screen.queryByTestId('invite-sign-in-first')).toBeNull();
        expect(screen.getByText('수락')).toBeTruthy();
    });
});

describe('InviteAcceptScreen — paired session', () => {
    it('replaces the accept with a log-out and says why', async () => {
        const onAccept = jest.fn();
        const onPairedLogout = jest.fn();
        setup({ onAccept, onPairedLogout, signIn: <button type="button">Google로 로그인</button> });

        expect(screen.getByText('다른 기기로 로그인 중이에요. 이 초대를 받으려면 먼저 로그아웃해 주세요')).toBeTruthy();
        expect(screen.queryByText('Google로 로그인')).toBeNull();
        expect(screen.queryByText('수락')).toBeNull();
        await userEvent.click(screen.getByText('로그아웃'));
        expect(onPairedLogout).toHaveBeenCalled();
        expect(onAccept).not.toHaveBeenCalled();
    });
});
