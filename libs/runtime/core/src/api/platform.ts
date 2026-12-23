import { runtimeInstance } from '../engine/runtimeInstance';
import type { RuntimePlatform } from '../engine/platform';

export type { RuntimePlatform };

export const providePlatform = (platform: RuntimePlatform): void => {
    runtimeInstance().platform = platform;
};

export const resetPlatformForTests = (): void => {
    runtimeInstance().platform = null;
};

export const handedInPlatform = (): RuntimePlatform | null => runtimeInstance().platform;
