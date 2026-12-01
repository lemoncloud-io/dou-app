import { useCustomMutation } from '../../../reactUtils/hooks/useCustomMutation';
import type { UserBody } from '@lemoncloud/chatic-backend-api';
import type { DomainUser } from '@chatic/runtime/api';
import { logger } from '@chatic/bridges';
import { registerUser } from '@chatic/runtime/api';

export const useRegisterUser = () =>
    useCustomMutation<DomainUser, string, UserBody>(registerUser, {
        onSuccess: () => {
            logger.info('AUTH', 'User registered successfully');
        },
    });
