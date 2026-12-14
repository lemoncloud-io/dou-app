import type { RuntimeDeclaration, SessionOwnerChoice, WebHostFacts } from '@chatic/runtime-hybrid-web';

import { SIGNED_OUT_KEY_PREFIXES } from '../app/runtime/signedOutKeys';
import { isRelayCloud, RELAY_CLOUD_ID } from '@chatic/runtime-react';

export type WebRuntimeDeclaration = RuntimeDeclaration<WebHostFacts, SessionOwnerChoice>;

export const webRuntimePolicies = {
    signedOutKeyPrefixes: SIGNED_OUT_KEY_PREFIXES,
    data: {
        repositories: {
            user: { persistEmbeddedSite: context => isRelayCloud(context.cid ?? RELAY_CLOUD_ID) },
        },
    },
} satisfies Pick<WebRuntimeDeclaration, 'signedOutKeyPrefixes' | 'data'>;
