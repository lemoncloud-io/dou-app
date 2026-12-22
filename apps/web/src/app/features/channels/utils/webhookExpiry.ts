import type { WebhookExpiryPresetId } from '@chatic/feature-channels';

export const WEBHOOK_EXPIRY_PRESETS = [
    { id: 'never', labelKey: 'chat.settings.webhooks.expiryNever' },
    { id: '7', labelKey: 'chat.settings.webhooks.expiry7' },
    { id: '30', labelKey: 'chat.settings.webhooks.expiry30' },
    { id: '90', labelKey: 'chat.settings.webhooks.expiry90' },
] as const satisfies readonly { id: WebhookExpiryPresetId; labelKey: string }[];
