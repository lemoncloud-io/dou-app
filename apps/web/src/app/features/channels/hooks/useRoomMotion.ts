import { prefersReducedMotion } from '@chatic/design-system-patterns-mobile';

export interface RoomMotionGate {
    readonly current: boolean;
}

export const ALWAYS_LIVE: RoomMotionGate = { current: true };

export const isPageVisible = (): boolean => typeof document === 'undefined' || document.visibilityState !== 'hidden';

export const canPlayRoomMotion = (gate: RoomMotionGate): boolean =>
    gate.current && isPageVisible() && !prefersReducedMotion();
