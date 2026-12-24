import '@testing-library/jest-dom';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

let mockContactsStatus = 'DENIED';
const mockSave = jest.fn((_key: string, _value: unknown) => ({ ok: true }));
let isNativeValue = true;
let readContacts: () => Promise<unknown> = async () => ({ contacts: [], permission: 'denied' });

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/logger', () => ({
    logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: jest.fn() }),
}));
jest.mock('@chatic/runtime-react', () => {
    const testing = require('@chatic/runtime-react/testing');
    return testing.fakeRuntimeModule({
        settings: {
            get: () => undefined,
            set: (key: string, value: unknown) => mockSave(key, value),
            useConfigValue: () => undefined,
        },
        get appShell() {
            return {
                ...testing.browserAppShell(),
                permissions: { asksOnce: false, status: async () => mockContactsStatus, request: jest.fn() },
            };
        },
        get links() {
            return isNativeValue
                ? { ...testing.browserLinks(), kind: 'shell', contacts: { read: () => readContacts() } }
                : testing.browserLinks();
        },
    });
});

import { appReturned } from '../../permissions/lib/permissionGate';
import { usePermissionStore } from '../../permissions/stores/usePermissionStore';
import { ContactInviteTab } from './ContactInviteTab';

const renderTab = () =>
    render(
        <ContactInviteTab
            active
            maxSelection={10}
            sendSingle={jest.fn()}
            sendBatch={jest.fn()}
            onSent={jest.fn()}
            onRequestLink={jest.fn()}
        />
    );

const animate = jest.fn((_frames: Keyframe[], _options?: KeyframeAnimationOptions) => ({
    cancel: jest.fn(),
    onfinish: null,
}));

beforeEach(() => {
    mockContactsStatus = 'DENIED';
    mockSave.mockClear();
    usePermissionStore.setState({ statuses: {}, guide: null, isGuideOpen: false });
    isNativeValue = true;
    readContacts = async () => ({ contacts: [], permission: 'denied' });
    animate.mockClear();
    Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: () => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() }),
    });
    (Element.prototype as unknown as { animate: typeof animate }).animate = animate;
});

describe('ContactInviteTab — permission guide motion', () => {
    it('opens the permission guide with a collapse when the contacts read comes back denied', async () => {
        renderTab();

        expect(screen.queryByText('permissions.contacts.offTitle')).not.toBeInTheDocument();
        expect(await screen.findByText('permissions.contacts.offTitle')).toBeInTheDocument();
        await waitFor(() => expect(animate).toHaveBeenCalled());
        const [frames] = animate.mock.calls[0];
        expect(frames[0]).toMatchObject({ height: '0px', opacity: 0 });
    });

    it('draws the web guide still on the first paint, with no entrance', () => {
        isNativeValue = false;
        renderTab();

        expect(screen.getByText('inviteFriends.webGuide.title')).toBeInTheDocument();
        expect(animate).not.toHaveBeenCalled();
    });

    it('draws the guide with no motion when reduced motion is asked for', async () => {
        Object.defineProperty(window, 'matchMedia', {
            configurable: true,
            value: () => ({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() }),
        });
        renderTab();

        expect(await screen.findByText('permissions.contacts.offTitle')).toBeInTheDocument();
        expect(animate).not.toHaveBeenCalled();
    });

    it('keeps the refusal, and lists the contacts once the person comes back with the permission on', async () => {
        renderTab();
        expect(await screen.findByText('permissions.contacts.offTitle')).toBeInTheDocument();
        expect(mockSave).toHaveBeenCalledWith('ui.permissionsRefused', { CONTACTS: true });

        mockContactsStatus = 'GRANTED';
        readContacts = async () => ({
            contacts: [
                { recordID: 'c1', displayName: 'Mina', phoneNumbers: [{ label: 'm', number: '010-1234-5678' }] },
            ],
            permission: 'granted',
        });
        await act(() => appReturned());

        expect(await screen.findByText('Mina')).toBeInTheDocument();
        expect(screen.queryByText('permissions.contacts.offTitle')).not.toBeInTheDocument();
    });

    it('says a failed read is a failed read, and reads again on the tap', async () => {
        readContacts = async () => Promise.reject(new Error('timeout'));
        renderTab();

        expect(await screen.findByText('inviteFriends.loadFailed.title')).toBeInTheDocument();
        expect(screen.queryByText('permissions.contacts.offTitle')).not.toBeInTheDocument();

        readContacts = async () => ({ contacts: [], permission: 'granted' });
        fireEvent.click(screen.getByRole('button', { name: 'inviteFriends.loadFailed.retry' }));

        expect(await screen.findByText('inviteFriends.noInvitableContacts')).toBeInTheDocument();
    });
});
