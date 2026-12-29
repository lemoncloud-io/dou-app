import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

import { MemberProfileDialog } from './MemberProfileDialog';
import type { AvatarRef } from '@chatic/runtime-react';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/design-system-components-mobile', () => ({
    ProfileAvatar: ({ alt }: { alt?: string }) => <div data-testid="avatar" aria-label={alt} />,
    Button: ({ children, disabled, onClick }: any) => (
        <button data-testid="scope-next" disabled={disabled} onClick={onClick}>
            {children}
        </button>
    ),
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    ModalTopBar: ({ title }: { title?: string }) => <div>{title}</div>,
    MenuCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ListRow: ({ title, onClick, ...rest }: { title: React.ReactNode; onClick?: () => void; role?: string }) => (
        <button onClick={onClick} role={rest.role} aria-checked={(rest as any)['aria-checked']}>
            {title}
        </button>
    ),
    BottomSheet: ({ open, title, children, footer }: any) =>
        open ? (
            <div role="dialog" aria-label={title}>
                {children}
                {footer}
            </div>
        ) : null,
}));
jest.mock('../../../ui/components/CopyEmailRow', () => ({
    CopyEmailRow: ({ email }: { email: string }) => <div>email:{email}</div>,
}));
const mockWorkEmailOf = jest.fn((_id: string | null) => '');
jest.mock('../hooks/useMemberWorkEmail', () => ({ useMemberWorkEmail: (id: string | null) => mockWorkEmailOf(id) }));
jest.mock('@chatic/design-system-assets/icons', () => ({
    IconCheck: () => <span data-testid="owner-check" />,
}));

const member = { id: 'u1', name: '김두유', avatar: { kind: 'none' } as AvatarRef };

beforeEach(() => jest.clearAllMocks());

describe('MemberProfileDialog — 뷰어/대상 분기', () => {
    it('대상=나: 프로필 설정만 노출하고 클릭 시 onOpenProfileSettings 호출', () => {
        const onOpenProfileSettings = jest.fn();
        render(
            <MemberProfileDialog
                open
                onOpenChange={() => undefined}
                member={member}
                isSelf
                onOpenProfileSettings={onOpenProfileSettings}
            />
        );

        expect(screen.queryByText('chat.settings.removeMember')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('chat.settings.profileSettings'));
        expect(onOpenProfileSettings).toHaveBeenCalledTimes(1);
    });

    it('shows no action list to a viewer who may not remove the member', () => {
        render(<MemberProfileDialog open onOpenChange={() => undefined} member={member} canKick={false} />);

        expect(screen.queryAllByRole('button')).toEqual([]);
        expect(screen.queryByTestId('member-profile-actions')).not.toBeInTheDocument();
    });

    it('offers only removal to a viewer who may remove the member', () => {
        render(<MemberProfileDialog open onOpenChange={() => undefined} member={member} canKick />);

        expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['chat.settings.removeMember']);
    });

    it('offers no way to start a 1:1 when the host gives no handler, whoever is viewing', () => {
        const actions = () => screen.queryAllByRole('button').map(button => button.textContent);

        const owner = render(<MemberProfileDialog open onOpenChange={() => undefined} member={member} canKick />);
        expect(actions()).toEqual(['chat.settings.removeMember']);
        owner.unmount();

        render(<MemberProfileDialog open onOpenChange={() => undefined} member={member} canKick={false} />);
        expect(actions()).toEqual([]);
    });

    it('puts the start-1:1 row first when the host gives a handler, and runs it on tap', () => {
        const onStartDm = jest.fn();
        render(
            <MemberProfileDialog open onOpenChange={() => undefined} member={member} canKick onStartDm={onStartDm} />
        );

        const actions = screen.getAllByRole('button').map(button => button.textContent);
        expect(actions).toEqual(['cloudDm.startFromProfile', 'chat.settings.removeMember']);
        fireEvent.click(screen.getByText('cloudDm.startFromProfile'));
        expect(onStartDm).toHaveBeenCalledTimes(1);
    });

    it('never offers a 1:1 on my own profile, even with a handler', () => {
        render(
            <MemberProfileDialog open onOpenChange={() => undefined} member={member} isSelf onStartDm={jest.fn()} />
        );

        expect(screen.queryByText('cloudDm.startFromProfile')).not.toBeInTheDocument();
    });

    describe('remove: scope sheet, then a confirm per scope', () => {
        const openScopeSheet = () => fireEvent.click(screen.getByText('chat.settings.removeMember'));
        const scopeLabels = () => screen.queryAllByRole('radio', { hidden: true }).map(radio => radio.textContent);

        it('offers both scopes to a viewer who owns the room and the place', () => {
            render(
                <MemberProfileDialog
                    open
                    onOpenChange={() => undefined}
                    member={member}
                    canKick
                    canRemoveFromPlace
                    roomName="Room"
                    placeName="Place"
                />
            );
            openScopeSheet();

            expect(scopeLabels()).toEqual([
                'chat.settings.removeScope.room.label',
                'chat.settings.removeScope.place.label',
            ]);
        });

        it('offers only the room scope to a room owner who does not own the place', () => {
            render(<MemberProfileDialog open onOpenChange={() => undefined} member={member} canKick />);
            openScopeSheet();

            expect(scopeLabels()).toEqual(['chat.settings.removeScope.room.label']);
        });

        it('offers only the place scope to a place owner who does not own the room', () => {
            render(<MemberProfileDialog open onOpenChange={() => undefined} member={member} canRemoveFromPlace />);
            openScopeSheet();

            expect(scopeLabels()).toEqual(['chat.settings.removeScope.place.label']);
        });

        it('keeps the bottom button disabled until a scope is picked', () => {
            render(<MemberProfileDialog open onOpenChange={() => undefined} member={member} canKick />);
            openScopeSheet();

            expect(screen.getByTestId('scope-next')).toBeDisabled();
            fireEvent.click(screen.getByText('chat.settings.removeScope.room.label'));
            expect(screen.getByTestId('scope-next')).toBeEnabled();
        });

        it('confirms the room scope in its own words, then runs onKick', async () => {
            const onKick = jest.fn();
            const onRemoveFromPlace = jest.fn();
            render(
                <MemberProfileDialog
                    open
                    onOpenChange={() => undefined}
                    member={member}
                    canKick
                    onKick={onKick}
                    canRemoveFromPlace
                    onRemoveFromPlace={onRemoveFromPlace}
                />
            );
            openScopeSheet();
            fireEvent.click(screen.getByText('chat.settings.removeScope.room.label'));
            fireEvent.click(screen.getByTestId('scope-next'));

            expect(await screen.findByText('chat.settings.removeScope.room.confirmTitle')).toBeInTheDocument();
            fireEvent.click(screen.getByText('chat.settings.removeScope.confirm'));
            expect(onKick).toHaveBeenCalledTimes(1);
            expect(onRemoveFromPlace).not.toHaveBeenCalled();
        });

        it('confirms the place scope in its own words, then runs onRemoveFromPlace', async () => {
            const onKick = jest.fn();
            const onRemoveFromPlace = jest.fn();
            render(
                <MemberProfileDialog
                    open
                    onOpenChange={() => undefined}
                    member={member}
                    canKick
                    onKick={onKick}
                    canRemoveFromPlace
                    onRemoveFromPlace={onRemoveFromPlace}
                />
            );
            openScopeSheet();
            fireEvent.click(screen.getByText('chat.settings.removeScope.place.label'));
            fireEvent.click(screen.getByTestId('scope-next'));

            expect(await screen.findByText('chat.settings.removeScope.place.confirmTitle')).toBeInTheDocument();
            fireEvent.click(screen.getByText('chat.settings.removeScope.confirm'));
            expect(onRemoveFromPlace).toHaveBeenCalledTimes(1);
            expect(onKick).not.toHaveBeenCalled();
        });
    });

    it('대상이 방장이면 소유자 뱃지를 노출한다', () => {
        render(<MemberProfileDialog open onOpenChange={() => undefined} member={member} memberIsOwner />);
        expect(screen.getByTestId('owner-check')).toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'chat.settings.badge.owner' })).toBeInTheDocument();
    });

    it('carries no owner mark for a member who does not own the room', () => {
        render(<MemberProfileDialog open onOpenChange={() => undefined} member={member} />);
        expect(screen.queryByRole('img', { name: 'chat.settings.badge.owner' })).not.toBeInTheDocument();
    });
});

describe('MemberProfileDialog — work email', () => {
    afterEach(() => mockWorkEmailOf.mockReturnValue(''));

    it('shows the address a member registered', () => {
        mockWorkEmailOf.mockReturnValue('lee@company.com');
        render(<MemberProfileDialog open onOpenChange={() => undefined} member={member} />);
        expect(mockWorkEmailOf).toHaveBeenCalledWith('u1');
        expect(screen.getByText('email:lee@company.com')).toBeInTheDocument();
    });

    it('asks for no address on my own profile', () => {
        render(<MemberProfileDialog open onOpenChange={() => undefined} member={member} isSelf />);
        expect(mockWorkEmailOf).toHaveBeenCalledWith(null);
        expect(screen.queryByText(/^email:/)).not.toBeInTheDocument();
    });
});
