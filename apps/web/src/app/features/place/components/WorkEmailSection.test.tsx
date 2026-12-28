import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

const retry = jest.fn();
let mockUserId = 'me';
let mockWorkEmail = { status: 'ready', email: '', retry };

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/runtime-react', () => ({
    runtime: {
        data: { useMyWorkEmail: () => mockWorkEmail },
        session: {
            useSessionSelection: () => ({ selectedCloudId: 'c1' }),
            useSessionIdentity: () => ({ userId: mockUserId }),
        },
    },
}));
jest.mock('../../../ui', () => ({
    InlineAction: ({ label, onClick }: { label: string; onClick: () => void }) => (
        <button onClick={onClick}>{label}</button>
    ),
}));
jest.mock('../../../ui/components/CopyEmailRow', () => ({
    CopyEmailRow: ({ email }: { email: string }) => <div>row:{email}</div>,
}));

import { WorkEmailSection } from './WorkEmailSection';

const view = () => render(<WorkEmailSection onRegister={jest.fn()} />);

beforeEach(() => {
    jest.useFakeTimers();
    retry.mockClear();
});
afterEach(() => jest.useRealTimers());

describe('WorkEmailSection', () => {
    it('leaves no trace where the server has no work email', () => {
        mockWorkEmail = { status: 'unavailable', email: '', retry };
        expect(view().container).toBeEmptyDOMElement();
    });

    it('offers another read after a failure', () => {
        mockWorkEmail = { status: 'error', email: '', retry };
        view();
        fireEvent.click(screen.getByText('workEmail.retry'));
        expect(retry).toHaveBeenCalledTimes(1);
    });

    it('turns the register row into the address only after the way back from the edit page', () => {
        mockUserId = 'returning';
        mockWorkEmail = { status: 'ready', email: '', retry };
        const first = view();
        expect(screen.getByText('workEmail.register')).toBeInTheDocument();
        first.unmount();

        mockWorkEmail = { status: 'ready', email: 'kim@company.com', retry };
        view();
        expect(screen.getByText('workEmail.register')).toBeInTheDocument();
        expect(screen.queryByText('row:kim@company.com')).not.toBeInTheDocument();

        act(() => jest.advanceTimersByTime(400));
        expect(screen.getByText('row:kim@company.com')).toBeInTheDocument();
    });

    it("never shows one account's address in another's section", () => {
        mockUserId = 'account-a';
        mockWorkEmail = { status: 'ready', email: 'a@company.com', retry };
        const { rerender } = view();
        mockUserId = 'account-b';
        mockWorkEmail = { status: 'ready', email: 'b@company.com', retry };
        rerender(<WorkEmailSection onRegister={jest.fn()} />);
        expect(screen.getByText('row:b@company.com')).toBeInTheDocument();
        expect(screen.queryByText('row:a@company.com')).not.toBeInTheDocument();
    });

    it('shows a registered address at once on the first visit', () => {
        mockUserId = 'first-visit';
        mockWorkEmail = { status: 'ready', email: 'kim@company.com', retry };
        view();
        expect(screen.getByText('row:kim@company.com')).toBeInTheDocument();
        expect(screen.queryByText('workEmail.register')).not.toBeInTheDocument();
    });
});
