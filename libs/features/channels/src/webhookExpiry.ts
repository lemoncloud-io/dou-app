const DAY_MS = 24 * 60 * 60 * 1000;

export const WEBHOOK_EXPIRY_DAYS = { never: 0, '7': 7, '30': 30, '90': 90 } as const;

export type WebhookExpiryPresetId = keyof typeof WEBHOOK_EXPIRY_DAYS;

export const expiresAtForPreset = (id: WebhookExpiryPresetId, now: number = Date.now()): number => {
    const days: number = WEBHOOK_EXPIRY_DAYS[id] ?? 0;
    return days > 0 ? now + days * DAY_MS : 0;
};
