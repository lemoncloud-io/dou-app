import { useLocation } from 'react-router-dom';

import { logger } from '@chatic/logger';

import { canGoBackInApp, readHistoryIndex } from '../../../navigation';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import type { LoginLocationState } from './useNavigateToLogin';

export const useLeaveLogin = () => {
    const location = useLocation();
    const navigate = useNavigateWithTransition();

    return () => {
        const { returnTo } = (location.state ?? {}) as LoginLocationState;
        const cameFromInsideTheApp = !!returnTo && canGoBackInApp();
        logger.info(
            'auth.login_leave',
            `leaving login — ${cameFromInsideTheApp ? 'back to origin' : 'fallback to home'}`,
            {
                hadReturnTo: !!returnTo,
                depth: readHistoryIndex(),
                wentBack: cameFromInsideTheApp,
            }
        );
        const leaving = cameFromInsideTheApp
            ? navigate(-1)
            : navigate(ROUTES.home, { replace: true, transition: true, direction: 'back' });
        void Promise.resolve(leaving).catch(error =>
            logger.error('auth.login_leave_failed', 'could not leave the login screen', { error })
        );
    };
};
