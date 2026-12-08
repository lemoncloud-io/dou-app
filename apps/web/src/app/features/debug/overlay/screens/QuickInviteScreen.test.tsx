import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { QuickInviteScreen } from './QuickInviteScreen';
import { setDebugLanguageForTests } from '../../i18n';

const issue = jest.fn();
const issueCloud = jest.fn();
const setEnabled = jest.fn();
let mockEnabled = false;
let mockCanToggle = true;
let mockCloudId = 'default';
let mockChannels: Array<{ id: string; name?: string; stereo?: string; sid?: string }> = [];
let mockIsGuest = false;
let mockLinkedPhone: 'linked' | 'absent' | 'unknown' = 'linked';

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            useRuntimeProfile: () => ({ isGuest: mockIsGuest }),
            useSessionSelection: () => ({ selectedCloudId: mockCloudId, selectedSiteId: 'site-1' }),
        },
    })
);
jest.mock('../../../invite/hooks/useQuickInvite', () => ({
    ...jest.requireActual('../../../invite/hooks/useQuickInvite'),
    useQuickInvite: () => ({ issueRelay: issue, issueCloud }),
    useQuickInviteEnabled: () => ({ canToggle: mockCanToggle, isEnabled: mockEnabled, setEnabled }),
}));
jest.mock('../sharedObservationStore', () => ({
    useDebugObservation: () => ({
        activeCloud: { channels: mockChannels },
        otherCloud: null,
        room: null,
        roomFocus: null,
    }),
}));
jest.mock('../../../../hooks', () => ({
    useLinkedAccounts: () => ({ phone: mockLinkedPhone, social: 'unknown' }),
}));
jest.mock('../../../auth/components/PhoneVerifySheet', () => ({
    PhoneVerifySheet: ({ mode }: { mode: string }) => <div>verify-sheet:{mode}</div>,
}));

describe('QuickInviteScreen', () => {
    let restoreLanguage: () => void;

    beforeEach(() => {
        jest.clearAllMocks();
        mockEnabled = false;
        mockCanToggle = true;
        mockIsGuest = false;
        mockLinkedPhone = 'linked';
        mockCloudId = 'default';
        mockChannels = [];
        restoreLanguage = setDebugLanguageForTests('en');
    });
    afterEach(() => restoreLanguage());

    it('hides the issue button while the toggle is off', async () => {
        render(<QuickInviteScreen />);

        expect(screen.queryByRole('button', { name: 'Issue an invite' })).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole('switch'));
        expect(setEnabled).toHaveBeenCalledWith(true);
    });

    it('disables the switch while config keeps the key locked on this build', () => {
        mockCanToggle = false;
        render(<QuickInviteScreen />);

        expect(screen.getByRole('switch')).toBeDisabled();
        expect(
            screen.getByText('Locked on this build. Unlock the config overrides (debug code) to change it.')
        ).toBeInTheDocument();
        expect(screen.queryByText('Turn it on to issue invites from here.')).not.toBeInTheDocument();
    });

    it('shows the fictional number and link of an issued invite', async () => {
        mockEnabled = true;
        issue.mockResolvedValue({
            invite: { id: 'inv-1', code: 'ABC123', deeplink: 'https://dev.example/s?code=ABC123' },
            phone: '+12025550142',
            nationalPhone: '2025550142',
            name: 'Debug 42',
        });
        render(<QuickInviteScreen />);

        await userEvent.click(screen.getByRole('button', { name: 'Issue an invite' }));

        expect(await screen.findByText('2025550142 (+12025550142)')).toBeInTheDocument();
        expect(screen.getByText('https://dev.example/s?code=ABC123')).toBeInTheDocument();
        expect(screen.getByText('ABC123')).toBeInTheDocument();
    });

    it('explains a 403 as a missing verification', async () => {
        mockEnabled = true;
        issue.mockRejectedValue(new Error('403 NOT ALLOWED - main user only'));
        render(<QuickInviteScreen />);

        await userEvent.click(screen.getByRole('button', { name: 'Issue an invite' }));

        expect(await screen.findByText('The server refused (403): verify a number first.')).toBeInTheDocument();
    });

    it('offers login verification to a guest', async () => {
        mockEnabled = true;
        mockIsGuest = true;
        render(<QuickInviteScreen />);

        await userEvent.click(screen.getByRole('button', { name: 'Verify a number' }));

        expect(screen.getByText('verify-sheet:login')).toBeInTheDocument();
    });

    it('offers link verification to a signed-in account with no number', async () => {
        mockEnabled = true;
        mockLinkedPhone = 'absent';
        render(<QuickInviteScreen />);

        await userEvent.click(screen.getByRole('button', { name: 'Verify a number' }));

        expect(screen.getByText('verify-sheet:link')).toBeInTheDocument();
    });
    describe('cloud mode', () => {
        it('asks to switch to a cloud while DoU Home is open', async () => {
            mockEnabled = true;
            render(<QuickInviteScreen />);

            await userEvent.click(screen.getByRole('radio', { name: /Cloud/ }));

            expect(screen.getByText('Switch to a cloud first. DoU Home is open now.')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Issue an invite' })).toBeDisabled();
        });

        it('invites into the place with no room by default', async () => {
            mockEnabled = true;
            mockCloudId = 'cloud-1';
            issueCloud.mockResolvedValue({
                invite: { id: 'ci-1' },
                phone: '+12025550133',
                nationalPhone: '2025550133',
                name: 'Debug 33',
                link: 'https://dev.example/s?code=c1&api=x',
            });
            render(<QuickInviteScreen />);

            await userEvent.click(screen.getByRole('radio', { name: /Cloud/ }));
            await userEvent.click(screen.getByRole('button', { name: 'Issue an invite' }));

            expect(issueCloud).toHaveBeenCalledWith({ siteId: 'site-1' });
            expect(await screen.findByText('https://dev.example/s?code=c1&api=x')).toBeInTheDocument();
            expect(screen.getAllByText('This place (no room)').length).toBeGreaterThan(0);
        });

        it('offers only the group rooms of the session place and invites into the chosen one', async () => {
            mockEnabled = true;
            mockCloudId = 'cloud-1';
            mockChannels = [
                { id: 'g1', name: 'Team', stereo: 'public', sid: 'site-1' },
                { id: 'g2', name: 'Elsewhere', stereo: 'public', sid: 'site-2' },
                { id: 'd1', name: 'Peer', stereo: 'dm', sid: 'site-1' },
                { id: 's1', name: 'Me', stereo: 'self', sid: 'site-1' },
            ];
            issueCloud.mockResolvedValue({
                invite: { id: 'ci-2' },
                phone: '+12025550134',
                nationalPhone: '2025550134',
                name: 'Debug 34',
                link: 'https://dev.example/s?code=c2',
                channelId: 'g1',
            });
            render(<QuickInviteScreen />);

            await userEvent.click(screen.getByRole('radio', { name: /Cloud/ }));
            expect(screen.queryByRole('option', { name: 'Room: Peer' })).not.toBeInTheDocument();
            expect(screen.queryByRole('option', { name: 'Room: Me' })).not.toBeInTheDocument();
            expect(screen.queryByRole('option', { name: 'Room: Elsewhere' })).not.toBeInTheDocument();
            await userEvent.selectOptions(screen.getByRole('combobox'), 'g1');
            await userEvent.click(screen.getByRole('button', { name: 'Issue an invite' }));

            expect(issueCloud).toHaveBeenCalledWith({ siteId: 'site-1', channelId: 'g1' });
            expect(await screen.findByText('Team')).toBeInTheDocument();
        });

        it('says nothing was issued when the session moved to another place', async () => {
            mockEnabled = true;
            mockCloudId = 'cloud-1';
            const { SessionPlaceMismatchError } = jest.requireActual('../../../invite/hooks/useQuickInvite');
            issueCloud.mockRejectedValue(new SessionPlaceMismatchError());
            render(<QuickInviteScreen />);

            await userEvent.click(screen.getByRole('radio', { name: /Cloud/ }));
            await userEvent.click(screen.getByRole('button', { name: 'Issue an invite' }));

            expect(
                await screen.findByText('The session is on another place right now, so nothing was issued. Try again.')
            ).toBeInTheDocument();
        });

        it('explains a cloud 403 as an owner-only action, without the verify prompt', async () => {
            mockEnabled = true;
            mockCloudId = 'cloud-1';
            issueCloud.mockRejectedValue(new Error('403 NOT ALLOWED - not the owner'));
            render(<QuickInviteScreen />);

            await userEvent.click(screen.getByRole('radio', { name: /Cloud/ }));
            await userEvent.click(screen.getByRole('button', { name: 'Issue an invite' }));

            expect(
                await screen.findByText('The server refused (403): only the owner of this place can invite.')
            ).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Verify a number' })).not.toBeInTheDocument();
        });
    });

    it('offers login verification after a 1:1 403 even when the role cache says verified', async () => {
        mockEnabled = true;
        issue.mockRejectedValue(new Error('403 NOT ALLOWED - main user only'));
        render(<QuickInviteScreen />);

        await userEvent.click(screen.getByRole('button', { name: 'Issue an invite' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Verify a number' }));

        expect(screen.getByText('verify-sheet:login')).toBeInTheDocument();
    });
});
