export const CLOUD_NAME_MAX = 20;

export const cloudNameLength = (name: string): number => Array.from(name).length;

export const clampCloudName = (name: string): string => Array.from(name).slice(0, CLOUD_NAME_MAX).join('');
