import type { PairingTarget } from '@chatic/http';

export type PairingCloudKind = 'owned' | 'invited';

type CloudInput = { id?: string; name?: string };

export interface PairingCloud {
    id: string;
    name?: string;
    kind: PairingCloudKind;
}

export const MAX_PAIRING_TARGETS = 20;

export const pairingClouds = (
    owned: ReadonlyArray<CloudInput>,
    ...invited: ReadonlyArray<ReadonlyArray<CloudInput>>
): PairingCloud[] => {
    const seen = new Set<string>();
    const clouds: PairingCloud[] = [];
    const add = (cloud: CloudInput, kind: PairingCloudKind) => {
        if (!cloud.id || seen.has(cloud.id)) return;
        seen.add(cloud.id);
        clouds.push({ id: cloud.id, ...(cloud.name && { name: cloud.name }), kind });
    };
    owned.forEach(cloud => add(cloud, 'owned'));
    invited.flat().forEach(cloud => add(cloud, 'invited'));
    return clouds;
};

export const accountTargets = (clouds: ReadonlyArray<PairingCloud>): PairingTarget[] => [
    { type: 'relay' },
    ...clouds.slice(0, MAX_PAIRING_TARGETS - 1).map(cloud => ({ type: 'cloud' as const, cloudId: cloud.id })),
];

export const cloudCounts = (clouds: ReadonlyArray<PairingCloud>): { owned: number; invited: number } => ({
    owned: clouds.filter(cloud => cloud.kind === 'owned').length,
    invited: clouds.filter(cloud => cloud.kind === 'invited').length,
});

export const singleCloudChoices = (
    clouds: ReadonlyArray<PairingCloud>,
    activeCloudId: string | null
): PairingCloud[] => {
    const active = clouds.find(cloud => cloud.id === activeCloudId);
    return active ? [active, ...clouds.filter(cloud => cloud !== active)] : [...clouds];
};
