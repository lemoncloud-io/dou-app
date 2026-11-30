import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import { runtime } from '@chatic/runtime-react';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { SetPasswordPage } from '../components';
import { ROUTES } from '../../../routes/paths';

export const ResetPasswordNewPage = () => {
    const navigate = useNavigateWithTransition();
    const { toast } = useToast();
    const { t } = useTranslation();
    const { state } = useLocation();
    const { email = '', code = '' } = (state as { email?: string; code?: string }) ?? {};
    const verifyAlias = runtime.session.useVerifyAlias();

    useEffect(() => {
        if (!email) navigate(ROUTES.account.resetPassword.root, { replace: true });
    }, [email, navigate]);

    const handleSubmit = async (password: string) => {
        try {
            await verifyAlias.mutateAsync({
                type: 'email',
                mode: 'find',
                step: 'change',
                alias: email,
                code,
                password,
            });
            toast({ title: t('resetPassword.success') });
            setTimeout(() => navigate(ROUTES.auth.login, { replace: true }), 1500);
        } catch {
            toast({ title: t('resetPassword.changeFailed'), variant: 'destructive' });
        }
    };

    return <SetPasswordPage translationPrefix="resetPassword" onSubmit={handleSubmit} />;
};
