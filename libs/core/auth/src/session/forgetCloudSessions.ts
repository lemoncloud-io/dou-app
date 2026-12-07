import { cloudStore, sessionSignal } from '@chatic/session';

import { pairedClouds } from '../pairing/pairedClouds';
import { forgetExchangesInFlight, resetCloudIdentityRefusals } from './cloudTokens';

export const forgetCloudSessions = (): void => {
    sessionSignal.batch(() => {
        cloudStore.clearSession();
        cloudStore.clearCachedCloudTokens();
        cloudStore.clearCloudIdentities();
        cloudStore.clearRecentClouds();
        cloudStore.clearReclaimedClouds();
        cloudStore.clearDelegateRefusals();
        pairedClouds.clear();
    });
    forgetExchangesInFlight();
    resetCloudIdentityRefusals();
};
