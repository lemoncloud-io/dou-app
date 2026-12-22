export const CHANNEL_DESC_MAX = 250;

export const normalizeChannelDesc = (value: string | undefined | null): string => (value ?? '').trim();
