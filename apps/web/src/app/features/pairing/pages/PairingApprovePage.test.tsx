import { act, fireEvent, render, screen } from '@testing-library/react';

import { PairingApprovePage } from './PairingApprovePage';

const navigate = jest.fn();
const toast = jest.fn();
let mockDecided: ((decision: 'approved' | 'denied') => void) | null = null;
let mockNow = 0;
let mockCanGoBack = true;
let mockNative = true;
let mockPaired = false;
let mockEnabled = true;
let mockGuest = false;
let mockClouds: Array<{ id: string; name: string }> = [];
let mockInvited: Array<{ id: string; name: string }> = [];
let mockSelected = 'default';
let mockJoined: Array<{ id: string; name: string }> | undefined;
let mockJoinedState: 'off' | 'loading' | 'error' = 'off';
let mockCatalogRead = true;
let mockInvitedRead = true;
const joinedQuery = () => {
    if (mockJoined) return { data: mockJoined, isSuccess: true, isError: false, isPending: false, fetchStatus: 'idle' };
    if (mockJoinedState === 'loading') {
        return { isSuccess: false, isError: false, isPending: true, fetchStatus: 'fetching' };
    }
    if (mockJoinedState === 'error') return { isSuccess: false, isError: true, isPending: false, fetchStatus: 'idle' };
    return { isSuccess: false, isError: false, isPending: true, fetchStatus: 'idle' };
};
const approval = {
    code: '',
    setCode: jest.fn(),
    state: { step: 'input' } as { step: string; check?: unknown },
    error: null as string | null,
    refusedIds: [] as string[],
    approve: jest.fn(),
    deny: jest.fn(),
    retry: jest.fn(),
    reset: jest.fn(),
};
const scanPairingQr = jest.fn();
const openSettings = jest.fn();
let mockLive = false;

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }),
}));
jest.mock('react-router-dom', () => ({ Navigate: ({ to }: { to: string }) => <div data-testid="redirect">{to}</div> }));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => navigate,
}));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            useIsPairedSession: () => mockPaired,
            useSessionSelection: () => ({ selectedCloudId: mockSelected }),
        },
        appShell: {
            ...require('@chatic/runtime-react/testing').browserAppShell(),
            systemSettings: { open: () => openSettings() },
        },
        get signIn() {
            const tab = require('@chatic/runtime-react/testing').browserSignIn();
            return mockNative ? { ...tab, sessionScope: 'device', approvesPairing: true } : tab;
        },
    })
);
jest.mock('../../../hooks', () => ({
    useDevicePairingEnabled: () => mockEnabled,
    useIsAccountGuest: () => mockGuest,
    useCloudSessionCatalog: () => ({ clouds: mockClouds, hasCloudCatalog: mockCatalogRead }),
    useInvitedClouds: () => ({ invitedClouds: mockInvited, hasReadInvitedClouds: mockInvitedRead }),
    useCloudName: () => (id?: string) => [...mockClouds, ...mockInvited].find(c => c.id === id)?.name || id || '',
}));
jest.mock('../../../navigation', () => ({ canGoBackInApp: () => mockCanGoBack }));
jest.mock('../../../hooks/useCloudAccess', () => ({ useJoinedCloudList: () => joinedQuery() }));
jest.mock('../../../ui/components', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
jest.mock('../hooks', () => ({
    useNow: () => mockNow,
    usePairingApproval: ({ onDecided }: { onDecided: (decision: 'approved' | 'denied') => void }) => {
        mockDecided = onDecided;
        return approval;
    },
}));
jest.mock('../lib/scanPairingQr', () => ({ scanPairingQr: () => scanPairingQr() }));
jest.mock('../lib/liveQrScanner', () => ({ canScanLive: () => mockLive }));
jest.mock('../components/QrScannerSheet', () => ({
    QrScannerSheet: (p: { onCode: (c: string) => void; onClose: () => void; onUnavailable: (r: string) => void }) => (
        <div data-testid="live-scanner">
            <button onClick={() => p.onCode('07344168')}>live-code</button>
            <button onClick={p.onClose}>live-close</button>
            <button onClick={() => p.onUnavailable('denied')}>live-denied</button>
            <button onClick={() => p.onUnavailable('failed')}>live-failed</button>
        </div>
    ),
}));

const CHECK = {
    pairingId: 'p-1',
    purpose: 'web',
    deviceId: 'd-1',
    client: { name: 'Chrome · macOS', platform: 'web' },
    expiredAt: 60_000,
};

beforeEach(() => {
    jest.clearAllMocks();
    mockNative = true;
    mockPaired = false;
    mockEnabled = true;
    mockGuest = false;
    mockClouds = [];
    mockInvited = [];
    mockSelected = 'default';
    mockJoined = undefined;
    mockJoinedState = 'off';
    mockCatalogRead = true;
    mockInvitedRead = true;
    mockLive = false;
    mockNow = 0;
    mockCanGoBack = true;
    mockDecided = null;
    Object.assign(approval, { code: '', state: { step: 'input' }, error: null, refusedIds: [] });
});

describe('PairingApprovePage', () => {
    it.each([
        ['in a browser', () => (mockNative = false)],
        ['on a secondary device', () => (mockPaired = true)],
        ['on a guest app — it has no sign-in of its own to hand on', () => (mockGuest = true)],
        ['with the flag off', () => (mockEnabled = false)],
    ])('is not available %s', (_label, arrange) => {
        arrange();
        render(<PairingApprovePage />);

        expect(screen.getByTestId('redirect').textContent).toBe('/mypage');
    });

    describe('with a camera stream', () => {
        beforeEach(() => (mockLive = true));

        it('scans live and fills the input with the code it reads', () => {
            render(<PairingApprovePage />);

            fireEvent.click(screen.getByTestId('pairing-approve-scan'));
            fireEvent.click(screen.getByText('live-code'));

            expect(approval.setCode).toHaveBeenCalledWith('07344168');
            expect(screen.queryByTestId('live-scanner')).toBeNull();
            expect(scanPairingQr).not.toHaveBeenCalled();
        });

        it('closes without a word or a photo when the person closes it', () => {
            render(<PairingApprovePage />);

            fireEvent.click(screen.getByTestId('pairing-approve-scan'));
            fireEvent.click(screen.getByText('live-close'));

            expect(screen.queryByTestId('live-scanner')).toBeNull();
            expect(scanPairingQr).not.toHaveBeenCalled();
            expect(screen.queryByText(/pairing.approve.scan(Denied|OldApp|NotOurs|NoQr)/)).toBeNull();
        });

        it('falls back to a photo when the camera stream cannot be opened', async () => {
            scanPairingQr.mockResolvedValue({ kind: 'code', code: '07344168' });
            render(<PairingApprovePage />);

            fireEvent.click(screen.getByTestId('pairing-approve-scan'));
            fireEvent.click(screen.getByText('live-failed'));
            await Promise.resolve();

            expect(scanPairingQr).toHaveBeenCalled();
            expect(approval.setCode).toHaveBeenCalledWith('07344168');
        });

        it('takes a refused camera as the answer: a note, no photo camera', () => {
            render(<PairingApprovePage />);

            fireEvent.click(screen.getByTestId('pairing-approve-scan'));
            fireEvent.click(screen.getByText('live-denied'));

            expect(screen.getByText('pairing.approve.scanDenied')).not.toBeNull();
            expect(scanPairingQr).not.toHaveBeenCalled();
        });

        it('offers Settings for a refused camera, the only place it can be allowed again', () => {
            render(<PairingApprovePage />);

            fireEvent.click(screen.getByTestId('pairing-approve-scan'));
            fireEvent.click(screen.getByText('live-denied'));
            expect(screen.getByText('pairing.approve.cameraRefused.title')).not.toBeNull();
            fireEvent.click(screen.getByRole('button', { name: 'pairing.approve.cameraRefused.settings' }));

            expect(openSettings).toHaveBeenCalledTimes(1);
            expect(screen.queryByText('pairing.approve.cameraRefused.title')).toBeNull();
            expect(screen.getByText('pairing.approve.scanDenied')).not.toBeNull();
        });

        it('does not offer Settings when the camera failed for another reason', async () => {
            scanPairingQr.mockResolvedValue({ kind: 'cancel' });
            render(<PairingApprovePage />);

            fireEvent.click(screen.getByTestId('pairing-approve-scan'));
            fireEvent.click(screen.getByText('live-failed'));
            await Promise.resolve();

            expect(screen.queryByText('pairing.approve.cameraRefused.title')).toBeNull();
        });
    });

    it('fills the input from a photographed QR where no camera stream exists', async () => {
        scanPairingQr.mockResolvedValue({ kind: 'code', code: '07344168' });
        render(<PairingApprovePage />);

        fireEvent.click(screen.getByTestId('pairing-approve-scan'));
        await screen.findByTestId('pairing-approve-scan');
        await Promise.resolve();

        expect(approval.setCode).toHaveBeenCalledWith('07344168');
    });

    it.each([
        ['oldApp', 'pairing.approve.scanOldApp'],
        ['notOurs', 'pairing.approve.scanNotOurs'],
        ['noQr', 'pairing.approve.scanNoQr'],
    ])('explains a %s scan', async (kind, message) => {
        scanPairingQr.mockResolvedValue({ kind });
        render(<PairingApprovePage />);

        fireEvent.click(screen.getByTestId('pairing-approve-scan'));

        expect(await screen.findByText(message)).not.toBeNull();
        expect(approval.setCode).not.toHaveBeenCalled();
    });

    it('says nothing when the camera was cancelled', async () => {
        scanPairingQr.mockResolvedValue({ kind: 'cancel' });
        render(<PairingApprovePage />);

        fireEvent.click(screen.getByTestId('pairing-approve-scan'));
        await Promise.resolve();

        expect(screen.queryByText(/pairing.approve.scan(OldApp|NotOurs|NoQr)/)).toBeNull();
    });

    it('shows the lookup error in words', () => {
        approval.error = 'expired';
        render(<PairingApprovePage />);

        expect(screen.getByTestId('pairing-approve-error').textContent).toBe('pairing.approve.errors.expired');
    });

    it('asks about the device that just showed the QR and lists what it can use', () => {
        approval.state = { step: 'confirm', check: CHECK };
        mockClouds = [{ id: '1000002', name: 'Lemon' }];
        mockInvited = [{ id: '1000009', name: 'Lime' }];
        mockJoined = [{ id: '1000010', name: 'Pear' }];
        render(<PairingApprovePage />);

        expect(screen.getByText('pairing.approve.question')).not.toBeNull();
        expect(screen.getByTestId('pairing-approve-client').textContent).toBe('pairing.devices.kind.web');
        expect(screen.getByText('pairing.approve.justShown')).not.toBeNull();
        expect(screen.getByTestId('pairing-approve-scope').textContent).toBe(
            'pairing.approve.home' +
                `pairing.approve.clouds:${JSON.stringify({
                    count: 2,
                    parts: 'pairing.approve.cloudsOwned:{"count":1} · pairing.approve.cloudsJoined:{"count":1}',
                })}`
        );
        expect(screen.getByText('pairing.approve.onlyYours')).not.toBeNull();
    });

    it('leaves a count out of the cloud line when it is zero', () => {
        approval.state = { step: 'confirm', check: CHECK };
        mockClouds = [{ id: '1000002', name: 'Lemon' }];
        render(<PairingApprovePage />);

        expect(screen.getByTestId('pairing-approve-scope').textContent).toContain(
            JSON.stringify({ count: 1, parts: 'pairing.approve.cloudsOwned:{"count":1}' })
        );
    });

    it('asks the same question for a phone, and names it by its kind', () => {
        approval.state = { step: 'confirm', check: { ...CHECK, client: { name: 'iPhone', platform: 'ios' } } };
        render(<PairingApprovePage />);

        expect(screen.getByText('pairing.approve.question')).not.toBeNull();
        expect(screen.getByTestId('pairing-approve-client').textContent).toBe('pairing.devices.kind.phone');
    });

    it('signs the computer in to the account and every cloud this account is in, in one approval', () => {
        approval.state = { step: 'confirm', check: CHECK };
        mockClouds = [{ id: 'default', name: 'DoU' } as { id: string; name: string }, { id: '1000002', name: 'Lemon' }];
        mockInvited = [{ id: '1000009', name: 'Lime' }];
        mockJoined = [
            { id: '1000009', name: 'Lime' },
            { id: '1000010', name: 'Pear' },
        ];
        render(<PairingApprovePage />);

        fireEvent.click(screen.getByTestId('pairing-approve-submit'));

        expect(approval.approve).toHaveBeenCalledWith([
            { type: 'relay' },
            { type: 'cloud', cloudId: '1000002' },
            { type: 'cloud', cloudId: '1000009' },
            { type: 'cloud', cloudId: '1000010' },
        ]);
    });

    it('trusts the server list of joined clouds over the clouds cached on this phone', () => {
        approval.state = { step: 'confirm', check: CHECK };
        mockInvited = [{ id: 'left', name: 'Left' }];
        mockJoined = [{ id: '1000010', name: 'Pear' }];
        render(<PairingApprovePage />);

        fireEvent.click(screen.getByTestId('pairing-approve-submit'));

        expect(approval.approve).toHaveBeenCalledWith([{ type: 'relay' }, { type: 'cloud', cloudId: '1000010' }]);
    });

    it.each([
        ['the cloud catalog', () => (mockCatalogRead = false)],
        ['the cached invited clouds', () => (mockInvitedRead = false)],
        ['the joined clouds', () => (mockJoinedState = 'loading')],
    ])('waits for %s before it can sign in', (_label, arrange) => {
        approval.state = { step: 'confirm', check: CHECK };
        mockClouds = [{ id: '1000002', name: 'Lemon' }];
        arrange();
        render(<PairingApprovePage />);

        expect(screen.getByTestId('pairing-approve-clouds-loading')).not.toBeNull();
        expect(screen.getByTestId('pairing-approve-submit').hasAttribute('disabled')).toBe(true);
        expect(screen.getByTestId('pairing-approve-one-cloud').hasAttribute('disabled')).toBe(true);
    });

    it('says so when the joined clouds could not be read, and still signs in', () => {
        approval.state = { step: 'confirm', check: CHECK };
        mockClouds = [{ id: '1000002', name: 'Lemon' }];
        mockJoinedState = 'error';
        render(<PairingApprovePage />);

        expect(screen.getByTestId('pairing-approve-joined-failed')).not.toBeNull();
        fireEvent.click(screen.getByTestId('pairing-approve-submit'));
        expect(approval.approve).toHaveBeenCalledWith([{ type: 'relay' }, { type: 'cloud', cloudId: '1000002' }]);
    });

    it('counts only the clouds it can send and says how many are left out', () => {
        approval.state = { step: 'confirm', check: CHECK };
        mockClouds = Array.from({ length: 22 }, (_, i) => ({ id: `c${i}`, name: `C${i}` }));
        render(<PairingApprovePage />);

        expect(screen.getByTestId('pairing-approve-scope').textContent).toContain('"count":19');
        expect(screen.getByTestId('pairing-approve-clouds-left').textContent).toBe(
            'pairing.approve.cloudsLeft:{"count":3}'
        );
    });

    it('sends the clouds in their own order, not the active cloud first', () => {
        approval.state = { step: 'confirm', check: CHECK };
        mockClouds = [{ id: '1000002', name: 'Lemon' }];
        mockInvited = [{ id: '1000009', name: 'Lime' }];
        mockSelected = '1000009';
        render(<PairingApprovePage />);

        fireEvent.click(screen.getByTestId('pairing-approve-submit'));

        expect(approval.approve).toHaveBeenCalledWith([
            { type: 'relay' },
            { type: 'cloud', cloudId: '1000002' },
            { type: 'cloud', cloudId: '1000009' },
        ]);
    });

    it('signs in to the account alone when the account is in no cloud, and offers no single cloud', () => {
        approval.state = { step: 'confirm', check: CHECK };
        render(<PairingApprovePage />);

        expect(screen.queryByTestId('pairing-approve-one-cloud')).toBeNull();
        expect(screen.queryByTestId('pairing-approve-shared')).toBeNull();
        fireEvent.click(screen.getByTestId('pairing-approve-submit'));
        expect(approval.approve).toHaveBeenCalledWith([{ type: 'relay' }]);
    });

    describe('picking clouds', () => {
        const open = () => {
            approval.state = { step: 'confirm', check: CHECK };
            mockClouds = [{ id: '1000002', name: 'Lemon' }];
            mockInvited = [
                { id: '1000009', name: 'Lime' },
                { id: '1000010', name: 'Kiwi' },
            ];
            mockSelected = '1000009';
            const view = render(<PairingApprovePage />);
            fireEvent.click(screen.getByTestId('pairing-approve-one-cloud'));
            return view;
        };
        const row = (id: string) => screen.getByTestId(`pairing-target-${id}`);
        const submit = () => screen.getByTestId('pairing-approve-pick-submit');

        it('lists the clouds as checkboxes, the active cloud first and the only one checked', () => {
            open();

            expect(screen.getAllByTestId(/^pairing-target-/).map(item => item.getAttribute('data-testid'))).toEqual([
                'pairing-target-1000009',
                'pairing-target-1000002',
                'pairing-target-1000010',
            ]);
            expect(row('1000009').getAttribute('aria-checked')).toBe('true');
            expect(row('1000002').getAttribute('aria-checked')).toBe('false');
            expect(row('1000002').textContent).toContain('pairing.done.owned');
            expect(row('1000010').textContent).toContain('pairing.done.joined');
            expect(screen.getByTestId('pairing-approve-pick-count').textContent).toBe(
                'pairing.approve.pickCount:{"count":1,"max":20}'
            );
        });

        it('names a joined cloud by the server list when no cached name knows it', () => {
            approval.state = { step: 'confirm', check: CHECK };
            mockClouds = [{ id: '1000002', name: 'Lemon' }];
            mockJoined = [{ id: '1000009', name: 'Lime' }];
            mockSelected = '1000009';
            render(<PairingApprovePage />);
            fireEvent.click(screen.getByTestId('pairing-approve-one-cloud'));

            expect(row('1000009').textContent).toContain('Lime');
            expect(submit().textContent).toBe('pairing.approve.pickSubmitOne:{"cloud":"Lime"}');
        });

        it('has no account row', () => {
            open();

            expect(screen.getByTestId('pairing-approve-cloud-list').textContent).not.toContain('pairing.done.home');
            expect(screen.getAllByTestId(/^pairing-target-/)).toHaveLength(3);
        });

        it('sends one checked cloud as an object', () => {
            open();

            expect(submit().textContent).toBe('pairing.approve.pickSubmitOne:{"cloud":"Lime"}');
            fireEvent.click(submit());

            expect(approval.approve).toHaveBeenCalledWith({ type: 'cloud', cloudId: '1000009' });
        });

        it('sends several checked clouds as an array, the active one first', () => {
            open();
            fireEvent.click(row('1000010'));
            fireEvent.click(row('1000002'));

            expect(submit().textContent).toBe('pairing.approve.pickSubmitMany:{"count":3}');
            fireEvent.click(submit());

            expect(approval.approve).toHaveBeenCalledWith([
                { type: 'cloud', cloudId: '1000009' },
                { type: 'cloud', cloudId: '1000002' },
                { type: 'cloud', cloudId: '1000010' },
            ]);
        });

        it('turns the button off with nothing checked', () => {
            open();
            fireEvent.click(row('1000009'));

            expect(submit().hasAttribute('disabled')).toBe(true);
            expect(submit().textContent).toBe('pairing.approve.pickSubmitNone');
        });

        it('selects all and clears all with one button', () => {
            open();
            const all = screen.getByTestId('pairing-approve-pick-all');
            expect(all.textContent).toBe('pairing.approve.pickSelectAll');

            fireEvent.click(all);
            expect(
                screen.getAllByRole('checkbox').filter(item => item.getAttribute('aria-checked') === 'true')
            ).toHaveLength(3);
            expect(all.textContent).toBe('pairing.approve.pickClearAll');

            fireEvent.click(all);
            expect(submit().hasAttribute('disabled')).toBe(true);
        });

        it('turns the other rows off at 20 checked clouds', () => {
            approval.state = { step: 'confirm', check: CHECK };
            mockClouds = Array.from({ length: 22 }, (_, i) => ({ id: `${1000100 + i}`, name: `C${i}` }));
            mockSelected = '1000100';
            render(<PairingApprovePage />);
            fireEvent.click(screen.getByTestId('pairing-approve-one-cloud'));
            fireEvent.click(screen.getByTestId('pairing-approve-pick-all'));

            expect(screen.getByTestId('pairing-approve-pick-count').textContent).toBe(
                'pairing.approve.pickCount:{"count":20,"max":20}'
            );
            expect(row('1000120').hasAttribute('disabled')).toBe(true);
            expect(row('1000100').hasAttribute('disabled')).toBe(false);
            fireEvent.click(screen.getByTestId('pairing-approve-pick-all'));
            expect(row('1000120').hasAttribute('disabled')).toBe(false);
        });

        it('keeps the sheet open on a partial refusal, unchecks and turns off the refused row, and says why', () => {
            const view = open();
            fireEvent.click(row('1000002'));
            approval.error = 'targetRefused';
            approval.refusedIds = ['1000002'];
            view.rerender(<PairingApprovePage />);

            expect(screen.getByTestId('pairing-approve-pick-refused').textContent).toBe(
                'pairing.approve.pickRefusedNote'
            );
            expect(row('1000002').getAttribute('aria-checked')).toBe('false');
            expect(row('1000002').hasAttribute('disabled')).toBe(true);
            expect(row('1000002').textContent).toContain('pairing.approve.pickRefused');
            expect(submit().textContent).toBe('pairing.approve.pickSubmitOne:{"cloud":"Lime"}');

            fireEvent.click(submit());
            expect(approval.approve).toHaveBeenCalledWith({ type: 'cloud', cloudId: '1000009' });
        });

        it('keeps a refused cloud out of select all', () => {
            const view = open();
            approval.refusedIds = ['1000002'];
            view.rerender(<PairingApprovePage />);

            fireEvent.click(screen.getByTestId('pairing-approve-pick-all'));

            expect(row('1000002').getAttribute('aria-checked')).toBe('false');
            expect(submit().textContent).toBe('pairing.approve.pickSubmitMany:{"count":2}');
        });
    });

    it('explains a shared computer in a tip', () => {
        approval.state = { step: 'confirm', check: CHECK };
        mockClouds = [{ id: '1000002', name: 'Lemon' }];
        render(<PairingApprovePage />);

        expect(screen.queryByRole('tooltip')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'pairing.approve.sharedWhy' }));
        expect(screen.getByRole('tooltip').textContent).toBe('pairing.approve.sharedTip');
    });

    it('declines and closes from the confirm step', () => {
        approval.state = { step: 'confirm', check: CHECK };
        render(<PairingApprovePage />);

        fireEvent.click(screen.getByTestId('pairing-approve-deny'));
        expect(approval.deny).toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
        expect(navigate).toHaveBeenCalledWith(-1);
    });

    it('shows an approval error next to the buttons', () => {
        approval.state = { step: 'confirm', check: CHECK };
        approval.error = 'alreadyHandled';
        render(<PairingApprovePage />);

        expect(screen.getByTestId('pairing-approve-error').textContent).toBe('pairing.approve.errors.alreadyHandled');
    });

    it('keeps approval off for a developer tool until it is confirmed', () => {
        approval.state = { step: 'confirm', check: { ...CHECK, purpose: 'debug' } };
        render(<PairingApprovePage />);

        const submit = screen.getByTestId('pairing-approve-submit') as HTMLButtonElement;
        expect(submit.disabled).toBe(true);
        fireEvent.click(screen.getByRole('checkbox', { name: 'pairing.approve.debugConfirm' }));
        expect(submit.disabled).toBe(false);
    });

    it.each([
        ['approved', 'pairing.approve.approved'],
        ['denied', 'pairing.approve.denied'],
    ] as const)('says the request was %s and goes back to where it came from', (decision, title) => {
        approval.state = { step: 'confirm', check: CHECK };
        render(<PairingApprovePage />);
        expect(navigate).not.toHaveBeenCalled();

        act(() => mockDecided?.(decision));

        expect(toast).toHaveBeenCalledWith({ title });
        expect(navigate).toHaveBeenCalledWith(-1);
    });

    it('goes to My page after a decision when the app has nothing behind it', () => {
        approval.state = { step: 'confirm', check: CHECK };
        mockCanGoBack = false;
        render(<PairingApprovePage />);

        act(() => mockDecided?.('approved'));

        expect(navigate).toHaveBeenCalledWith('/mypage', { replace: true });
    });

    it('counts down the time left on the request', () => {
        approval.state = { step: 'confirm', check: CHECK };
        mockNow = CHECK.expiredAt - 125_000;
        render(<PairingApprovePage />);

        expect(screen.getByTestId('pairing-approve-remaining').textContent).toBe(
            'pairing.approve.remaining:{"time":"2:05"}'
        );
    });

    it('offers to look the same code up again after a network failure', () => {
        approval.error = 'unknown';
        render(<PairingApprovePage />);

        fireEvent.click(screen.getByTestId('pairing-approve-retry'));
        expect(approval.retry).toHaveBeenCalled();
    });
});
