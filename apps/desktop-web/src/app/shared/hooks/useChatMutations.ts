import { runtime } from '@chatic/runtime-react';

import { getChatOutbox } from './useChatOutbox';

const OPTIONS: runtime.data.ChatMutationsOptions = { outbox: getChatOutbox };

export const useChatMutations = () => runtime.data.useChatMutations(OPTIONS);
