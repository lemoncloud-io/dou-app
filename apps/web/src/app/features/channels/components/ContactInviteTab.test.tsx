import '@testing-library/jest-dom';

import { render, screen, waitFor } from '@testing-library/react';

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
        get links() {
            return isNativeValue
                ? { ...testing.browserLinks(), kind: 'shell', contacts: { read: () => readContacts() } }
                : testing.browserLinks();
        },
    });
});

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

        expect(screen.queryByText('inviteFriends.permissionDenied.title')).not.toBeInTheDocument();
        expect(await screen.findByText('inviteFriends.permissionDenied.title')).toBeInTheDocument();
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

        expect(await screen.findByText('inviteFriends.permissionDenied.title')).toBeInTheDocument();
        expect(animate).not.toHaveBeenCalled();
    });
});
