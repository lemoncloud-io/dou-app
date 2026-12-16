import type { PairingApproveTarget, PairingTarget } from '@chatic/http';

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

export const initialPick = (clouds: ReadonlyArray<PairingCloud>, activeCloudId: string | null): string[] =>
    clouds.some(cloud => cloud.id === activeCloudId) && activeCloudId ? [activeCloudId] : [];

export const choosable = (
    clouds: ReadonlyArray<PairingCloud>,
    activeCloudId: string | null,
    refused: ReadonlySet<string>
): PairingCloud[] => singleCloudChoices(clouds, activeCloudId).filter(cloud => !refused.has(cloud.id));

export const togglePick = (picked: ReadonlyArray<string>, cloudId: string): string[] => {
    if (picked.includes(cloudId)) return picked.filter(id => id !== cloudId);
    return picked.length >= MAX_PAIRING_TARGETS ? [...picked] : [...picked, cloudId];
};

export const isEveryPicked = (choices: ReadonlyArray<PairingCloud>, picked: ReadonlyArray<string>): boolean => {
    const wanted = choices.slice(0, MAX_PAIRING_TARGETS);
    return wanted.length > 0 && wanted.every(cloud => picked.includes(cloud.id));
};

export const toggleAllPicks = (choices: ReadonlyArray<PairingCloud>, picked: ReadonlyArray<string>): string[] =>
    isEveryPicked(choices, picked) ? [] : choices.slice(0, MAX_PAIRING_TARGETS).map(cloud => cloud.id);

const chosenClouds = (choices: ReadonlyArray<PairingCloud>, picked: ReadonlyArray<string>): PairingCloud[] =>
    choices.filter(cloud => picked.includes(cloud.id)).slice(0, MAX_PAIRING_TARGETS);

export const pickedTargets = (choices: ReadonlyArray<PairingCloud>, picked: ReadonlyArray<string>): PairingTarget[] =>
    chosenClouds(choices, picked).map(cloud => ({ type: 'cloud' as const, cloudId: cloud.id }));

export const approveTargetOf = (targets: ReadonlyArray<PairingTarget>): PairingApproveTarget =>
    targets.length === 1 ? targets[0] : [...targets];

export type PickButton = { kind: 'none' } | { kind: 'one'; cloud: PairingCloud } | { kind: 'many'; count: number };

export const pickButton = (choices: ReadonlyArray<PairingCloud>, picked: ReadonlyArray<string>): PickButton => {
    const chosen = chosenClouds(choices, picked);
    if (chosen.length === 0) return { kind: 'none' };
    if (chosen.length === 1) return { kind: 'one', cloud: chosen[0] };
    return { kind: 'many', count: chosen.length };
};
