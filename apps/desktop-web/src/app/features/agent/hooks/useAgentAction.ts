import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useQueryClient, type QueryKey } from '@tanstack/react-query';

import { agentErrorText } from '../utils/agentRequest';
import { agentKeys } from './agentQueries';

export interface AgentNoticeState {
    failed: boolean;
    text: string;
}

export const useAgentAction = (refresh: QueryKey = agentKeys.all) => {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<AgentNoticeState | null>(null);

    const run = async (what: string, task: () => Promise<string>) => {
        setBusy(true);
        setNotice(null);
        try {
            setNotice({ failed: false, text: await task() });
        } catch (failure) {
            console.error(`[agent] ${what} failed`, failure);
            setNotice({ failed: true, text: agentErrorText(t, failure) });
        } finally {
            setBusy(false);
            void queryClient.invalidateQueries({ queryKey: refresh });
        }
    };

    return { busy, notice, clearNotice: () => setNotice(null), run };
};
