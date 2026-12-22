import type { ChatMediaKind } from '@chatic/ports';

export type { ChatMediaCounts, ChatMediaEntry, ChatMediaKind } from '@chatic/ports';

export const CHAT_MEDIA_KINDS: readonly ChatMediaKind[] = ['image', 'video', 'file', 'audio', 'link'];
