import type { CloudDelegationTokenView } from '@lemoncloud/chatic-backend-api';

import { readTokenClaims } from '@chatic/session';

export const isMemberDelegation = (delegationToken?: CloudDelegationTokenView | null): boolean => {
    const claims = readTokenClaims(delegationToken?.delegationToken);
    return claims?.typ === 'delegation' && claims.role === 'member';
};
