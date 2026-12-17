import '@testing-library/jest-dom';

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

let merged: unknown = null;
let accountId: string | null = null;
const save = jest.fn();
let candidates: { id: string }[] = [];
let joinedFetched = true;
let joinedList = { isFetched: true, isError: false, refetch: jest.fn() };
const toast = jest.fn();

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${o.count ?? o.kind}` : k),
    }),
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    CollapsibleSection: ({ title, children, footer, count, actions }: Record<string, React.ReactNode>) => (
        <section>
            <h3>{title}</h3>
            {count !== undefined && <span>count {count}</span>}
            {actions}
            {children}
            {footer}
        </section>
    ),
}));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
jest.mock('./InviteCloudItem', () => ({
    InviteCloudItem: ({ inviteCloud, tag }: { inviteCloud: { name?: string }; tag?: string }) => (
        <div>
            {inviteCloud.name}
            {tag && <span>{tag}</span>}
        </div>
    ),
}));
jest.mock('./PairedCloudItem', () => ({
    PairedCloudItem: ({ cloudId, name }: { cloudId: string; name?: string }) => (
        <div data-testid={`paired-cloud-${cloudId}`}>{name}</div>
    ),
}));
jest.mock('../../../../hooks/useCloudAccess', () => ({
    useSignedInAccountId: () => accountId,
    useJoinedCloudList: () => joinedList,
}));
jest.mock('../../../invite/hooks/useJoinedCloudRows', () => ({ useJoinedCloudRows: () => merged }));
jest.mock('../../../invite/hooks/useGuestCloudSave', () => ({
    useGuestCloudSave: () => ({ enabled: true, save, candidates, joinedFetched }),
}));
jest.mock('../../../invite/components/GuestCloudLoginSheet', () => ({
    GuestCloudLoginSheet: ({ cloudId }: { cloudId: string }) => <div role="dialog">sign in for {cloudId}</div>,
}));

import { useGuestCloudStore } from '../../../invite/stores/useGuestCloudStore';
import { InvitedCloudSection, joinedRowKind, MergedJoinedCloudSection } from './InvitedCloudSection';
import { useMoveFailureStore } from './useMoveFailureStore';
import { useRefusedMoveStore } from './useRefusedMoveStore';

const common = { selectedId: null, isSwitching: false, hasUnread: () => false, onSelectCloud: jest.fn() };
const row = (id: string, name: string, deviceOnly: boolean) => ({ cloud: { id, cid: id, name }, deviceOnly });
const renderMerged = (pairedRows: { cloudId: string; name?: string }[] = []) =>
    render(<MergedJoinedCloudSection {...common} deviceClouds={[]} catalogClouds={[]} pairedRows={pairedRows} />);
const rowOf = (id: string) => screen.getByTestId(`joined-cloud-${id}`);

beforeEach(() => {
    jest.clearAllMocks();
    merged = null;
    accountId = null;
    candidates = [];
    joinedFetched = true;
    joinedList = { isFetched: true, isError: false, refetch: jest.fn() };
    useGuestCloudStore.setState({ sheetOpen: false });
    useRefusedMoveStore.setState({ refused: {} });
    useMoveFailureStore.setState({ failures: {} });
});

describe('InvitedCloudSection (flag off)', () => {
    it('H1 H4: lists the device clouds with no tag and no move button', () => {
        render(<InvitedCloudSection {...common} clouds={[{ id: 'c1', cid: 'c1', name: 'One' }]} />);

        expect(screen.getByText('One')).toBeInTheDocument();
        expect(screen.getByText('cloudSessionSheet.sectionInvited')).toBeInTheDocument();
        expect(screen.queryByText('guestCloud.kind.deviceOnly')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'guestCloud.list.move' })).not.toBeInTheDocument();
    });
});

describe('MergedJoinedCloudSection (flag on)', () => {
    it('E1 E2: heads the section "joined" with its ⓘ, tags a device-only cloud and offers to move it', () => {
        merged = { hiddenSavedCount: 0, rows: [row('s1', 'Server', false), row('c1', 'Device', true)] };
        renderMerged();

        expect(screen.getByRole('heading', { name: 'guestCloud.kind.joined' })).toBeInTheDocument();
        expect(screen.getByTestId('cloud-kind-info-joined')).toBeInTheDocument();
        expect(within(rowOf('c1')).getByTestId('cloud-kind-tag-withoutLogin')).toHaveTextContent(
            'guestCloud.kind.deviceOnly'
        );
        expect(within(rowOf('c1')).getByRole('button', { name: 'guestCloud.list.move' })).toBeInTheDocument();
        expect(within(rowOf('s1')).queryByTestId(/cloud-kind-tag/)).toBeNull();
        expect(within(rowOf('s1')).queryByRole('button', { name: 'guestCloud.list.move' })).toBeNull();
    });

    it('S19 ④: signed out, Move opens the sign-in sheet for that cloud and moves nothing yet', () => {
        merged = { hiddenSavedCount: 0, rows: [row('c1', 'Device', true)] };
        renderMerged();

        fireEvent.click(screen.getByRole('button', { name: 'guestCloud.list.move' }));

        expect(screen.getByRole('dialog')).toHaveTextContent('sign in for c1');
        expect(save).not.toHaveBeenCalled();
    });

    it('S19 ①: signed in, Move moves the cloud at once and says so', async () => {
        accountId = 'A';
        save.mockResolvedValueOnce([{ id: 'c1', outcome: 'saved' }]);
        merged = { hiddenSavedCount: 0, rows: [row('c1', 'Device', true)] };
        renderMerged();

        fireEvent.click(screen.getByRole('button', { name: 'guestCloud.list.move' }));

        await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: 'guestCloud.list.moved' }));
        expect(save).toHaveBeenCalledWith(['c1']);
        expect(useGuestCloudStore.getState().sheetOpen).toBe(false);
    });

    it('opens the move screen after a move when other clouds are still only on this phone', async () => {
        accountId = 'A';
        candidates = [{ id: 'c1' }, { id: 'c2' }];
        save.mockResolvedValueOnce([{ id: 'c1', outcome: 'saved' }]);
        merged = { hiddenSavedCount: 0, rows: [row('c1', 'Device', true)] };
        renderMerged();

        fireEvent.click(screen.getByRole('button', { name: 'guestCloud.list.move' }));

        await waitFor(() => expect(useGuestCloudStore.getState().sheetOpen).toBe(true));
    });

    it('L1 L2: a refused move says it cannot be moved and remembers it for that account', async () => {
        accountId = 'A';
        save.mockResolvedValueOnce([{ id: 'c1', outcome: 'conflict' }]);
        merged = { hiddenSavedCount: 0, rows: [row('c1', 'Device', true)] };
        renderMerged();

        fireEvent.click(screen.getByRole('button', { name: 'guestCloud.list.move' }));

        expect(await screen.findByTestId('cloud-move-failure-c1')).toHaveTextContent('guestCloud.list.failure.unknown');
        expect(useRefusedMoveStore.getState().refused).toEqual({ A: { c1: true } });
    });

    it('L3: a cloud the server no longer knows is not marked as refused', async () => {
        accountId = 'A';
        save.mockResolvedValueOnce([{ id: 'c1', outcome: 'hidden' }]);
        merged = { hiddenSavedCount: 0, rows: [row('c1', 'Device', true)] };
        renderMerged();

        fireEvent.click(screen.getByRole('button', { name: 'guestCloud.list.move' }));

        expect(await screen.findByTestId('cloud-move-failure-c1')).toHaveTextContent(
            'guestCloud.list.failure.unavailable'
        );
        expect(useRefusedMoveStore.getState().refused).toEqual({});
    });

    it('says the move failed when saving throws', async () => {
        accountId = 'A';
        save.mockRejectedValueOnce(new Error('cache'));
        merged = { hiddenSavedCount: 0, rows: [row('c1', 'Device', true)] };
        renderMerged();

        fireEvent.click(screen.getByRole('button', { name: 'guestCloud.list.move' }));

        expect(await screen.findByTestId('cloud-move-failure-c1')).toHaveTextContent('guestCloud.list.failure.network');
        expect(screen.getByRole('button', { name: 'guestCloud.list.retry' })).toBeInTheDocument();
    });

    it('names why a link was refused: another account, or a member as another user', async () => {
        accountId = 'A';
        const refusal = (message: string) =>
            Object.assign(new Error('409'), { response: { status: 409, data: message } });
        save.mockResolvedValueOnce([
            { id: 'c1', outcome: 'conflict', error: refusal('another account is already linked') },
        ]);
        merged = { hiddenSavedCount: 0, rows: [row('c1', 'Device', true)] };
        renderMerged();

        fireEvent.click(screen.getByRole('button', { name: 'guestCloud.list.move' }));

        await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: 'guestCloud.list.failure.anotherAccount' }));
        expect(screen.queryByTestId('cloud-move-failure-c1')).not.toBeInTheDocument();
    });

    it('holds Move until the joined list has been read', () => {
        accountId = 'A';
        joinedFetched = false;
        merged = { hiddenSavedCount: 0, rows: [row('c1', 'Device', true)] };
        renderMerged();

        expect(screen.getByRole('button', { name: 'guestCloud.list.move' })).toBeDisabled();
    });

    it('shows a placeholder, not "nothing joined", while the joined list loads', () => {
        accountId = 'A';
        joinedList = { isFetched: false, isError: false, refetch: jest.fn() };
        merged = { hiddenSavedCount: 0, rows: [] };
        renderMerged();

        expect(screen.getByTestId('joined-clouds-loading')).toBeInTheDocument();
        expect(screen.queryByText('guestCloud.list.emptyJoined')).toBeNull();
    });

    it('offers a retry when the joined list failed', () => {
        accountId = 'A';
        joinedList = { isFetched: true, isError: true, refetch: jest.fn() };
        merged = { hiddenSavedCount: 0, rows: [] };
        renderMerged();

        fireEvent.click(screen.getByRole('button', { name: 'cloudSessionSheet.retry' }));
        expect(joinedList.refetch).toHaveBeenCalled();
    });

    it('L2: a cloud another account could not move stays movable for this account', () => {
        accountId = 'B';
        useRefusedMoveStore.setState({ refused: { A: { c1: true } } });
        merged = { hiddenSavedCount: 0, rows: [row('c1', 'Device', true)] };
        renderMerged();

        expect(within(rowOf('c1')).getByTestId('cloud-kind-tag-withoutLogin')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'guestCloud.list.move' })).toBeInTheDocument();
    });

    it('L2: once refused, the row reads "can\'t move" with its ⓘ and no button while signed in', () => {
        accountId = 'A';
        useRefusedMoveStore.setState({ refused: { A: { c1: true } } });
        merged = { hiddenSavedCount: 0, rows: [row('c1', 'Device', true)] };
        renderMerged();

        expect(within(rowOf('c1')).getByTestId('cloud-kind-tag-cannotMove')).toHaveTextContent(
            'guestCloud.kind.blocked'
        );
        expect(screen.queryByRole('button', { name: 'guestCloud.list.move' })).toBeNull();
    });

    it('S19 ②: signed out, says how many moved clouds come back after signing in', () => {
        merged = { hiddenSavedCount: 2, rows: [row('c4', 'Device', true)] };
        renderMerged();

        expect(screen.getByTestId('cloud-list-hidden-moved')).toHaveTextContent('guestCloud.list.hiddenSaved 2');
    });

    it('shows no count line when nothing is hidden', () => {
        merged = { hiddenSavedCount: 0, rows: [row('c4', 'Device', true)] };
        renderMerged();

        expect(screen.queryByTestId('cloud-list-hidden-moved')).toBeNull();
    });

    it('S19 QR: a cloud opened by QR is listed as "only this one is open", never with Move', () => {
        accountId = 'A';
        merged = { hiddenSavedCount: 0, rows: [row('q1', 'Device copy', true)] };
        renderMerged([{ cloudId: 'q1', name: 'QR Cloud' }]);

        expect(screen.getByTestId('paired-cloud-q1')).toHaveTextContent('QR Cloud');
        expect(screen.getByTestId('cloud-kind-tag-qrOpened')).toHaveTextContent('guestCloud.kind.pairedOnly');
        expect(screen.queryByTestId('joined-cloud-q1')).toBeNull();
        expect(screen.queryByRole('button', { name: 'guestCloud.list.move' })).toBeNull();
    });

    it('shows the empty state when nothing is joined', () => {
        merged = { hiddenSavedCount: 0, rows: [] };
        renderMerged();

        expect(screen.getByText('guestCloud.list.emptyJoined')).toBeInTheDocument();
    });
});

describe('joinedRowKind', () => {
    it.each([
        [false, false, false, 'joined'],
        [false, true, true, 'joined'],
        [true, false, false, 'withoutLogin'],
        [true, false, true, 'withoutLogin'],
        [true, true, false, 'withoutLogin'],
        [true, true, true, 'cannotMove'],
    ] as const)('deviceOnly=%s signedIn=%s refused=%s → %s', (deviceOnly, signedIn, refused, kind) => {
        expect(joinedRowKind(deviceOnly, signedIn, refused)).toBe(kind);
    });
});
