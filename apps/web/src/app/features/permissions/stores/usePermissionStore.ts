import { create } from 'zustand';

import type { KnownPermissionStatus, PermissionKind } from '../lib/permissionDecision';

export type PermissionGuideVariant = 'reason' | 'ask' | 'settings';

export type PermissionReady = 'granted' | 'unknown';

export interface PermissionAlternative {
    label: string;
    run?: () => void;
}

export interface PermissionGuide {
    id: number;
    kind: PermissionKind;
    variant: PermissionGuideVariant;
    phase: 'open' | 'granted';
    opensBeneath: boolean;
    alternative?: PermissionAlternative;
    onReady?: (answer: PermissionReady) => void;
}

interface PermissionState {
    statuses: Partial<Record<PermissionKind, KnownPermissionStatus | null>>;
    guide: PermissionGuide | null;
    isGuideOpen: boolean;
}

export const usePermissionStore = create<PermissionState>(() => ({
    statuses: {},
    guide: null,
    isGuideOpen: false,
}));
