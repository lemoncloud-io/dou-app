import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { InviteConfirmScreen, type InviteConfirmScreenProps } from './InviteConfirmScreen';
import type { InviteCountdown } from '@chatic/design-system-components';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => {
            const copy: Record<string, string> = {
                'inviteAccept.target.group': '그룹 대화',
                'inviteAccept.target.oneToOne': '1:1 대화',
                'inviteAccept.confirmScreen.room': '대화방에 초대받았어요',
                'inviteAccept.confirmScreen.cloud': '클라우드에 초대받았어요',
                'inviteAccept.confirmScreen.cloudFallback': '클라우드',
                'inviteAccept.decline': '거절',
                'inviteAccept.accept': '수락',
                'inviteAccept.acceptWithoutSignIn': '로그인 없이 수락',
                'inviteAccept.signInFirst.title': '로그인하면 다른 기기에서도 이 대화방이 보입니다',
                'inviteAccept.acceptWithSignIn': '로그인하고 수락',
                'inviteAccept.pairedSession.title':
                    '다른 기기로 로그인 중이에요. 이 초대를 받으려면 먼저 로그아웃해 주세요',
                'inviteAcceptVerify.note': '수락하면 휴대폰 번호를 한 번 확인합니다',
                'auth.logout': '로그아웃',
                'inviteAccept.close': '닫기',
            };
            if (key === 'inviteAccept.confirmScreen.roomBy') return `${opts?.name}님이\n대화방에 초대했어요`;
            if (key === 'inviteAccept.confirmScreen.cloudBy') return `${opts?.name}님이\n클라우드에 초대했어요`;
            if (key === 'inviteAccept.confirmScreen.timeLeft') return `${opts?.time} 남음`;
            if (key === 'inviteAccept.expiry.days') return `${opts?.n}일`;
            if (key === 'inviteAccept.expiry.hours') return `${opts?.n}시간`;
            if (key === 'inviteAccept.expiry.minutes') return `${opts?.n}분`;
            return copy[key] ?? key;
        },
    }),
}));

const countdown = (over: Partial<InviteCountdown> = {}): InviteCountdown => ({
    days: 0,
    hours: 23,
    minutes: 2,
    seconds: 3,
    isExpired: false,
    isImminent: false,
    ...over,
});

const setup = (over: Partial<InviteConfirmScreenProps> = {}) =>
    render(
        <InviteConfirmScreen
            inviterName="Sunny"
            placeName="레몬클라우드"
            targetName="주말 등산"
            countdown={countdown()}
            isAccepting={false}
            onAccept={jest.fn()}
            onClose={jest.fn()}
            {...over}
        />
    );

const card = () => within(screen.getByTestId('invite-summary-card'));

describe('InviteConfirmScreen — S4 layout', () => {
    it('names the inviter and the room in the heading', () => {
        setup();

        expect(screen.getByRole('heading').textContent).toBe('Sunny님이\n대화방에 초대했어요');
    });

    it('sits on the invite gradient, with no backdrop-filter layer', () => {
        const { container } = setup();

        expect(container.querySelector('[class*="bg-muted dark:bg-background"]')).not.toBeNull();
        expect(container.querySelector('[class*="backdrop-blur"]')).toBeNull();
    });

    it('falls back to a nameless heading', () => {
        setup({ inviterName: undefined });

        expect(screen.getByRole('heading').textContent).toBe('대화방에 초대받았어요');
    });

    it('shows one card with the room, the cloud and the largest unit of time left', () => {
        setup();

        expect(card().getByText('주말 등산')).toBeTruthy();
        expect(card().getByText(/레몬클라우드/).textContent).toBe('레몬클라우드 · 23시간 남음');
    });

    it('prefers the cloud name over the place name on the card', () => {
        setup({ cloudName: '등산 모임' });

        expect(card().getByText(/등산 모임/).textContent).toBe('등산 모임 · 23시간 남음');
    });

    it('counts days while more than a day is left', () => {
        setup({ countdown: countdown({ days: 2 }) });

        expect(card().getByText('2일 남음')).toBeTruthy();
    });

    it('turns the time red in the last minutes', () => {
        setup({ countdown: countdown({ hours: 0, minutes: 0, seconds: 42, isImminent: true }) });

        expect(card().getByText('00:00:42 남음').className).toContain('text-destructive');
    });

    it('names the room kind when the room has no name', () => {
        setup({ targetName: undefined, targetKind: 'oneToOne' });

        expect(card().getByText('1:1 대화')).toBeTruthy();
    });

    it('invites to the cloud itself for a place invite', () => {
        setup({ targetKind: 'place', targetName: undefined });

        expect(screen.getByRole('heading').textContent).toBe('Sunny님이\n클라우드에 초대했어요');
        expect(card().getByText('레몬클라우드')).toBeTruthy();
    });

    it('puts the phone line just above the buttons, with no hint button', () => {
        setup({ phoneCheckNote: true });

        expect(screen.getByTestId('invite-phone-note').textContent).toBe('수락하면 휴대폰 번호를 한 번 확인합니다');
        expect(screen.getByTestId('invite-phone-note').querySelector('button')).toBeNull();
    });

    it('has no phone line for an invite with no number', () => {
        setup();

        expect(screen.queryByTestId('invite-phone-note')).toBeNull();
    });

    it('fills accept green and decline grey, accept twice as wide', () => {
        setup();

        expect(screen.getByText('수락').closest('button')?.className).toContain('bg-primary');
        expect(screen.getByText('거절').closest('button')?.className).toContain('bg-action-soft');

        expect(screen.getByText('수락').closest('button')?.className).toContain('flex-[2]');
        expect(screen.getByText('거절').closest('button')?.className).toContain('flex-1');
    });

    it('closes from the top-right button', async () => {
        const onClose = jest.fn();
        setup({ onClose });

        await userEvent.click(screen.getByRole('button', { name: '닫기' }));
        expect(onClose).toHaveBeenCalled();
    });
});

describe('InviteConfirmScreen — sign in first (S7)', () => {
    it('makes signing in and accepting the main action and opens sign-in from it', async () => {
        const onSignInAccept = jest.fn();
        setup({ onSignInAccept });

        expect(screen.getByText('로그인하면 다른 기기에서도 이 대화방이 보입니다')).toBeTruthy();
        const main = screen.getByText('로그인하고 수락').closest('button');
        expect(main?.className).toContain('bg-primary');
        expect(main?.className).toContain('w-full');
        await userEvent.click(main as HTMLElement);
        expect(onSignInAccept).toHaveBeenCalled();
        expect(screen.queryByText('수락')).toBeNull();
    });

    it('keeps accepting without sign-in as a white outlined button, with the phone line under it', async () => {
        const onAccept = jest.fn();
        setup({ onAccept, onSignInAccept: jest.fn(), phoneCheckNote: true });

        const without = screen.getByText('로그인 없이 수락').closest('button') as HTMLElement;
        expect(without.className).toContain('bg-background');
        expect(without.className).toContain('border');
        expect(without.nextElementSibling).toBe(screen.getByTestId('invite-phone-note'));
        await userEvent.click(without);
        expect(onAccept).toHaveBeenCalled();
    });

    it('turns decline into a centred text button', async () => {
        const onDecline = jest.fn();
        setup({ onDecline, onSignInAccept: jest.fn() });

        const decline = screen.getByText('거절').closest('button') as HTMLElement;
        expect(decline.className).toContain('self-center');
        expect(decline.className).not.toContain('bg-action-soft');
        await userEvent.click(decline);
        expect(onDecline).toHaveBeenCalled();
    });

    it('holds both accepts while the sign-in is being picked up', () => {
        setup({ onSignInAccept: jest.fn(), isAccepting: true });

        expect(screen.getByText('로그인하고 수락').closest('button')).toHaveProperty('disabled', true);
        expect(screen.getByText('거절').closest('button')).toHaveProperty('disabled', true);
    });

    it('shows the plain accept without the sign-in block', () => {
        setup();

        expect(screen.queryByTestId('invite-sign-in-first')).toBeNull();
        expect(screen.getByText('수락')).toBeTruthy();
    });
});

describe('InviteConfirmScreen — paired session', () => {
    it('replaces the accept with a log-out and says why', async () => {
        const onAccept = jest.fn();
        const onPairedLogout = jest.fn();
        setup({
            onAccept,
            onPairedLogout,
            phoneCheckNote: true,
            onSignInAccept: jest.fn(),
        });

        expect(screen.getByText('다른 기기로 로그인 중이에요. 이 초대를 받으려면 먼저 로그아웃해 주세요')).toBeTruthy();
        expect(screen.queryByText('로그인하고 수락')).toBeNull();
        expect(screen.queryByTestId('invite-phone-note')).toBeNull();
        expect(screen.queryByText('수락')).toBeNull();
        await userEvent.click(screen.getByText('로그아웃'));
        expect(onPairedLogout).toHaveBeenCalled();
        expect(onAccept).not.toHaveBeenCalled();
    });
});
