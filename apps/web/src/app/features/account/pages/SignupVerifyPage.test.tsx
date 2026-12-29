import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const EMAIL = 'mina@user.test';
const CODE = '123456';

const navigate = jest.fn();
const verifyAlias = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-router-dom', () => ({ useLocation: () => ({ state: { email: EMAIL, userId: 'U1' } }) }));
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
    VerifyCodePage: ({ onVerify }: { onVerify: (code: string) => Promise<boolean> }) => (
        <button onClick={() => onVerify(CODE)}>verify</button>
    ),
}));

import { SignupVerifyPage } from './SignupVerifyPage';

describe('SignupVerifyPage', () => {
    it('hands the checked code to the password screen', async () => {
        verifyAlias.mockResolvedValue({});
        render(<SignupVerifyPage />);

        fireEvent.click(screen.getByRole('button', { name: 'verify' }));

        await waitFor(() =>
            expect(navigate).toHaveBeenCalledWith('/account/signup/password', {
                replace: true,
                state: { email: EMAIL, userId: 'U1', code: CODE },
            })
        );
    });
});
