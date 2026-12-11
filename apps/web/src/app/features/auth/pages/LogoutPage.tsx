import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { toast } from 'sonner';

import { logger } from '@chatic/logger';
import { LoadingFallback } from '@chatic/design-system-components';

import { useSessionLogout } from '../../../runtime/useSessionLogout';
import { useAccountScreensEnabled } from '../../../hooks/useAccountScreensEnabled';

export const LogoutPage = () => {
    const { t } = useTranslation();

    const logout = useSessionLogout();
    const accountScreens = useAccountScreensEnabled();
    const logoutCalled = useRef(false);

    useEffect(() => {
        if (logoutCalled.current) return;
        logoutCalled.current = true;
        toast(t(accountScreens ? 'mypage.accountScreens.logout.done' : 'oauth.logout'));
        logger.info('AUTH', '[LogoutPage] logout requested');
        void logout().catch(error => logger.error('AUTH', '[LogoutPage] logout failed', { error }));
    }, [accountScreens, logout, t]);

    return <LoadingFallback message={t('common.signout')} />;
};
