import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

const state = {
    enabled: true,
    accountId: null as string | null,
    paired: false,
    invited: [] as { id: string; name?: string; linkedAccount?: unknown }[],
    candidates: [] as { id: string }[],
};
const setSheetOpen = jest.fn();

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${o.count}` : k) }),
}));
jest.mock('@chatic/runtime-react', () => ({
    runtime: { session: { useIsPairedSession: () => state.paired } },
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    MenuCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ListRow: ({ title, subtitle, onClick }: { title: string; subtitle?: React.ReactNode; onClick: () => void }) => (
        <button onClick={onClick}>
            {title}
            {subtitle}
        </button>
    ),
}));
jest.mock('@chatic/design-system-components-mobile', () => ({
    Badge: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
    Button: ({ children, onClick, ...rest }: { children: React.ReactNode; onClick: () => void }) => (
        <button onClick={onClick} data-testid={(rest as { 'data-testid'?: string })['data-testid']}>
            {children}
        </button>
    ),
}));
jest.mock('./InfoHint', () => ({ InfoHint: ({ text }: { text: string }) => <i>{text}</i> }));
jest.mock('./GuestCloudLoginSheet', () => ({
    GuestCloudLoginSheet: ({ cloudId }: { cloudId: string }) => <div role="dialog">login for {cloudId}</div>,
}));
jest.mock('@chatic/design-system-assets/icons', () => ({ IconChevronRight: () => null }));
jest.mock('../../../hooks/useInvitedClouds', () => ({ useInvitedClouds: () => ({ invitedClouds: state.invited }) }));
jest.mock('../../../hooks/useCloudAccess', () => ({
    useGuestCloudSaveEnabled: () => state.enabled,
    useSignedInAccountId: () => state.accountId,
}));
jest.mock('../hooks/useGuestCloudSave', () => ({
    useGuestCloudSave: () => ({ enabled: true, candidates: state.candidates }),
}));
jest.mock('../stores/useGuestCloudStore', () => ({
    useGuestCloudStore: (pick: (s: { setSheetOpen: typeof setSheetOpen }) => unknown) => pick({ setSheetOpen }),
}));
jest.mock('./GuestCloudRowActions', () => ({
    GuestCloudRowActions: ({ cloudId }: { cloudId: string }) => <button>save {cloudId}</button>,
}));

import { DeviceOnlyCloudsCard, DeviceOnlyMoveRow, GuestCloudSaveRow } from './GuestCloudSaveRow';

describe('GuestCloudSaveRow', () => {
    beforeEach(() => {
        Object.assign(state, { enabled: true, accountId: null, paired: false, invited: [], candidates: [] });
        setSheetOpen.mockClear();
    });

    it('K1: signed out, lists the clouds joined without sign-in with a save button on each', () => {
        state.invited = [{ id: 'c1', name: 'Cloud One' }];
        render(<GuestCloudSaveRow />);

        expect(screen.getByText('guestCloud.myPageSignedOut 1')).toBeInTheDocument();
        expect(screen.getByText('Cloud One')).toBeInTheDocument();
        expect(screen.getByText('save c1')).toBeInTheDocument();
    });

    it('K6: signed out, shows nothing when the only cloud was saved to an account', () => {
        state.invited = [{ id: 'c1', name: 'Saved', linkedAccount: { state: 'account', uid: 'A' } }];
        const { container } = render(<GuestCloudSaveRow />);

        expect(container).toBeEmptyDOMElement();
    });

    it('D3: signed in, one row counts the candidates and reopens the save screen', () => {
        state.accountId = 'A';
        state.candidates = [{ id: 'c1' }, { id: 'c2' }];
        render(<GuestCloudSaveRow />);

        const row = screen.getByRole('button', { name: /guestCloud\.myPageRow 2/ });
        expect(row).toHaveTextContent('guestCloud.myPageRowHint');
        fireEvent.click(row);
        expect(setSheetOpen).toHaveBeenCalledWith(true);
    });

    it('K7: a session opened by QR shows no save row', () => {
        state.paired = true;
        state.invited = [{ id: 'c1', name: 'Cloud One' }];
        const { container } = render(<GuestCloudSaveRow />);

        expect(container).toBeEmptyDOMElement();
    });

    it('H1: shows nothing with the flag off', () => {
        state.enabled = false;
        state.invited = [{ id: 'c1', name: 'Cloud One' }];
        const { container } = render(<GuestCloudSaveRow />);

        expect(container).toBeEmptyDOMElement();
    });
});

describe('DeviceOnlyCloudsCard', () => {
    beforeEach(() => {
        Object.assign(state, { enabled: true, accountId: null, paired: false, invited: [], candidates: [] });
    });

    it('S11: counts the clouds, explains them, and moves one through sign-in', () => {
        state.invited = [
            { id: 'c1', name: 'Cloud One' },
            { id: 'c2', name: 'Moved', linkedAccount: { state: 'account', uid: 'A' } },
        ];
        render(<DeviceOnlyCloudsCard />);

        expect(screen.getByText('mypage.accountScreens.deviceOnly.title 1')).toBeInTheDocument();
        expect(screen.getByText('mypage.accountScreens.deviceOnly.info')).toBeInTheDocument();
        expect(screen.queryByText('guestCloud.kind.deviceOnly')).toBeNull();
        expect(screen.getByText('mypage.accountScreens.deviceOnly.leaveHint')).toBeInTheDocument();
        expect(screen.queryByText('Moved')).toBeNull();

        fireEvent.click(screen.getByTestId('device-only-move-c1'));
        expect(screen.getByRole('dialog')).toHaveTextContent('login for c1');
    });

    it('shows nothing without device-only clouds or with the move flag off', () => {
        const { container, unmount } = render(<DeviceOnlyCloudsCard />);
        expect(container).toBeEmptyDOMElement();
        unmount();

        state.enabled = false;
        state.invited = [{ id: 'c1' }];
        const second = render(<DeviceOnlyCloudsCard />);
        expect(second.container).toBeEmptyDOMElement();
    });
});

describe('DeviceOnlyMoveRow', () => {
    beforeEach(() => {
        Object.assign(state, { enabled: true, accountId: 'A', paired: false, invited: [], candidates: [] });
        setSheetOpen.mockClear();
    });

    it('S12: counts the clouds to move and opens the move sheet', () => {
        state.candidates = [{ id: 'c1' }];
        render(<DeviceOnlyMoveRow />);

        expect(screen.getByText('mypage.accountScreens.row.moveToAccount')).toBeInTheDocument();
        fireEvent.click(screen.getByText('mypage.accountScreens.deviceOnly.title 1'));
        expect(setSheetOpen).toHaveBeenCalledWith(true);
    });

    it('is gone when nothing is left to move', () => {
        const { container } = render(<DeviceOnlyMoveRow />);
        expect(container).toBeEmptyDOMElement();
    });
});
