import { cloudsKeys } from '@chatic/runtime/api/data';

import * as connection from '../../connection';
import * as session from '../../session';
import { useRuntimeRepositories } from './useRuntimeRepositories';
import { useSwitchGuard } from './useSwitchGuard';

export interface RuntimeGroups {
    data: {
        useRuntimeRepositories: typeof useRuntimeRepositories;
        useSwitchGuard: typeof useSwitchGuard;
        cloudsKeys: typeof cloudsKeys;
    };
    session: typeof session;
    connection: typeof connection;
}

export const liveRuntimeGroups = (): RuntimeGroups => ({
    data: { useRuntimeRepositories, useSwitchGuard, cloudsKeys },
    session,
    connection,
});
