import { runtime } from '@chatic/runtime-react';

import { beginChatSendTrace } from '../../../runtime/perf';

const OPTIONS: runtime.data.ChatMutationsOptions = { traceSend: beginChatSendTrace };

export const useChatMutations = () => runtime.data.useChatMutations(OPTIONS);
