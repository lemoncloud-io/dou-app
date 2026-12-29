import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const EMAIL = 'mina@user.test';
const CODE = '123456';
const PASSWORD = 'Orange-1234';

const navigate = jest.fn();
const verifyAlias = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-router-dom', () => ({ useLocation: () => ({ state: { email: EMAIL, userId: 'U1', code: CODE } }) }));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: jest.fn() }),
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: { useVerifyAlias: () => ({ mutateAsync: verifyAlias }) },
    })
);
jest.mock('../components', () => ({
    SetPasswordPage: ({ onSubmit }: { onSubmit: (password: string) => Promise<void> }) => (
        <button onClick={() => onSubmit(PASSWORD)}>submit</button>
    ),
}));

import { SignupPasswordPage } from './SignupPasswordPage';

describe('SignupPasswordPage', () => {
    it('sends the code with the password on the last step', async () => {
        verifyAlias.mockResolvedValue({});
        render(<SignupPasswordPage />);

        fireEvent.click(screen.getByRole('button', { name: 'submit' }));

        await waitFor(() =>
            expect(verifyAlias).toHaveBeenCalledWith({
                type: 'email',
                mode: 'signup',
                step: 'confirm',
                alias: EMAIL,
                userId: 'U1',
                code: CODE,
                password: PASSWORD,
            })
        );
    });
});
