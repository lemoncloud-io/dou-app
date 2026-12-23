import type { WebhookExpiryPresetId } from '@chatic/feature-channels';

export const WEBHOOK_EXPIRY_PRESETS = [
    { id: 'never', labelKey: 'channels.webhooks.expiryNever' },
    { id: '7', labelKey: 'channels.webhooks.expiry7' },
    { id: '30', labelKey: 'channels.webhooks.expiry30' },
    { id: '90', labelKey: 'channels.webhooks.expiry90' },
] as const satisfies readonly { id: WebhookExpiryPresetId; labelKey: string }[];
