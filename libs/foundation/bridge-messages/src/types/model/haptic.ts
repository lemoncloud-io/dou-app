import type { HapticKind } from '@chatic/ports';

export type { HapticKind };

export type TriggerHapticPayload = {
    kind: HapticKind;
};

export type OnTriggerHapticPayload = {};
