import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

let mockEnabled = true;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('react-router-dom', () => ({ Navigate: ({ to }: { to: string }) => <div>redirect:{to}</div> }));
jest.mock('../../../ui/components', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
jest.mock('../../../ui/components/SafeAreaBottomSpacer', () => ({ SafeAreaBottomSpacer: () => null }));
jest.mock('../hooks/useOneScreenLoginEnabled', () => ({ useOneScreenLoginEnabled: () => mockEnabled }));

import { AccountHelpPage } from './AccountHelpPage';

beforeEach(() => {
    mockEnabled = true;
});

describe('AccountHelpPage', () => {
    it('S9: explains the account, clouds and this device', () => {
        render(<AccountHelpPage />);

        expect(screen.getByText('accountHelp.title')).toBeInTheDocument();
        for (const key of ['account', 'cloud', 'device']) {
            expect(screen.getByText(`accountHelp.${key}.title`)).toBeInTheDocument();
            expect(screen.getByText(`accountHelp.${key}.body`)).toBeInTheDocument();
        }
    });

    it('S9: opens a common question in place', () => {
        render(<AccountHelpPage />);
        const details = screen.getByText('accountHelp.faq.newPhone.q').closest('details') as HTMLDetailsElement;

        expect(details.open).toBe(false);
        fireEvent.click(screen.getByText('accountHelp.faq.newPhone.q'));
        expect(details.open).toBe(true);
        expect(screen.getByText('accountHelp.faq.newPhone.a')).toBeInTheDocument();
    });

    it('goes home with the flag off', () => {
        mockEnabled = false;
        render(<AccountHelpPage />);

        expect(screen.getByText('redirect:/')).toBeInTheDocument();
    });
});
