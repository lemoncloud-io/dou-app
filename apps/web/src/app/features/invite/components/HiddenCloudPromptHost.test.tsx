import '@testing-library/jest-dom';

import { render, screen } from '@testing-library/react';

let mockPrompt: { cloudId: string; path: string; access: 'signIn' | 'otherAccount' } | null = null;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    AlertDialog: ({ title, description }: { title: string; description: string }) => (
        <div role="alertdialog">
            {title} {description}
        </div>
    ),
    BottomSheet: ({ title, children }: { title: string; children: React.ReactNode }) => (
        <div role="dialog">
            {title}
            {children}
        </div>
    ),
}));
jest.mock('../../../bridge/navigation/usePushNavigate', () => ({ usePushNavigate: () => jest.fn() }));
jest.mock('../../../hooks/useCloudAccess', () => ({ useGuestCloudSaveEnabled: () => true }));
jest.mock('../stores/useGuestCloudStore', () => ({
    useGuestCloudStore: (pick: (s: unknown) => unknown) =>
        pick({ hiddenPrompt: mockPrompt, setHiddenPrompt: jest.fn() }),
}));
jest.mock('./GuestSignInButtons', () => ({ GuestSignInButtons: () => <button>sign in</button> }));

import { HiddenCloudPromptHost } from './HiddenCloudPromptHost';

describe('HiddenCloudPromptHost', () => {
    it('J2: offers sign-in for a hidden cloud when signed out', () => {
        mockPrompt = { cloudId: 'c2', path: '/', access: 'signIn' };
        render(<HiddenCloudPromptHost />);

        expect(screen.getByRole('dialog')).toHaveTextContent('guestCloud.hidden.signIn.title');
        expect(screen.getByText('sign in')).toBeInTheDocument();
    });

    it('F4: says this account cannot open it, without the cloud name', () => {
        mockPrompt = { cloudId: 'c2', path: '/', access: 'otherAccount' };
        render(<HiddenCloudPromptHost />);

        const alert = screen.getByRole('alertdialog');
        expect(alert).toHaveTextContent('guestCloud.hidden.otherAccount.title');
        expect(alert).not.toHaveTextContent('c2');
    });
});
