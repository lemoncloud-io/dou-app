import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { EmailInputPage } from '../components';
import { ROUTES } from '../../../routes/paths';

export const SignupEmailPage = () => {
    const navigate = useNavigateWithTransition();
    const { toast } = useToast();
    const { t } = useTranslation();
    const userId = runtime.session.useSessionIdentity().userId ?? '';
    const verifyAlias = runtime.session.useVerifyAlias();

    const handleSubmit = async (email: string) => {
        try {
            await verifyAlias.mutateAsync({ type: 'email', mode: 'signup', step: 'send', alias: email, userId });
            navigate(ROUTES.account.signup.verify, { replace: true, state: { email, userId } });
            return true;
        } catch {
            toast({ title: t('signup.sendCodeFailed'), variant: 'destructive' });
            return false;
        }
    };

    return <EmailInputPage translationPrefix="signup" onSubmit={handleSubmit} />;
};
