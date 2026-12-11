import type { PairingTarget } from '@chatic/http';

export type PairingScope = { kind: 'account' } | { kind: 'allClouds' } | { kind: 'cloud'; cloudId: string };

export const pairingTargetsOf = (item: { target: PairingTarget; targets?: PairingTarget[] }): PairingTarget[] =>
    item.targets?.length ? item.targets : [item.target];

export const pairingScope = (item: { target: PairingTarget; targets?: PairingTarget[] }): PairingScope => {
    const targets = pairingTargetsOf(item);
    if (targets.some(target => target.type === 'relay')) {
        return targets.length > 1 ? { kind: 'allClouds' } : { kind: 'account' };
    }
    return { kind: 'cloud', cloudId: targets.find(target => target.cloudId)?.cloudId ?? '' };
};

export const pairingScopeLabel = (
    scope: PairingScope,
    t: (key: string, options?: Record<string, unknown>) => string,
    cloudName: (cloudId: string) => string
): string => {
    switch (scope.kind) {
        case 'account':
            return t('pairing.scope.account');
        case 'allClouds':
            return t('pairing.scope.allClouds');
        case 'cloud':
            return t('pairing.scope.cloudOnly', { cloud: cloudName(scope.cloudId) });
    }
};
