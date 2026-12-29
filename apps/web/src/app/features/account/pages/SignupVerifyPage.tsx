import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import { runtime } from '@chatic/runtime-react';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { VerifyCodePage } from '../components';
import { ROUTES } from '../../../routes/paths';

export const SignupVerifyPage = () => {
    const navigate = useNavigateWithTransition();
    const { toast } = useToast();
    const { t } = useTranslation();
    const { state } = useLocation();
    const { email = '', userId = '' } = (state as { email?: string; userId?: string }) ?? {};
    const verifyAlias = runtime.session.useVerifyAlias();

    useEffect(() => {
        if (!email) navigate(ROUTES.account.signup.root, { replace: true });
    }, [email, navigate]);

    const handleVerify = async (code: string) => {
        try {
            await verifyAlias.mutateAsync({ type: 'email', mode: 'signup', step: 'check', alias: email, userId, code });
            navigate(ROUTES.account.signup.password, { replace: true, state: { email, userId, code } });
            return true;
        } catch {
            toast({ title: t('signup.verifyFailed'), variant: 'destructive' });
            return false;
        }
    };

    const handleResend = async () => {
        try {
            await verifyAlias.mutateAsync({ type: 'email', mode: 'signup', step: 'resend', alias: email, userId });
        } catch {
            toast({ title: t('signup.resendFailed'), variant: 'destructive' });
        }
    };

    return <VerifyCodePage translationPrefix="signup" onVerify={handleVerify} onResend={handleResend} />;
};
