import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { EmailInputPage } from '../components';
import { ROUTES } from '../../../routes/paths';

export const ResetPasswordEmailPage = () => {
    const navigate = useNavigateWithTransition();
    const { toast } = useToast();
    const { t } = useTranslation();
    const findAlias = runtime.session.useFindAlias();
    const verifyAlias = runtime.session.useVerifyAlias();

    const handleSubmit = async (email: string) => {
        try {
            const result = await findAlias.mutateAsync({ type: 'email', alias: email });
            if (!result.hasUser) {
                toast({ title: t('resetPassword.accountNotFound'), variant: 'destructive' });
                return false;
            }
            await verifyAlias.mutateAsync({ type: 'email', mode: 'find', step: 'send', alias: email });
            navigate(ROUTES.account.resetPassword.verify, { replace: true, state: { email } });
            return true;
        } catch {
            toast({ title: t('resetPassword.sendCodeFailed'), variant: 'destructive' });
            return false;
        }
    };

    return <EmailInputPage translationPrefix="resetPassword" buttonLabelKey="sendCode" onSubmit={handleSubmit} />;
};
