import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { useQuery } from '@tanstack/react-query';

import { SettingsNavRow } from '@chatic/design-system-components-desktop';
import { getAgentApi, type AgentEngineState } from '@chatic/host-web-desktop-shell';

import { agentKeys } from '../hooks/agentQueries';
import { askAgent } from '../utils/agentRequest';

export const AgentEntryRow = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const state = useQuery({
        queryKey: agentKeys.state,
        queryFn: () => askAgent<AgentEngineState>({ action: 'state' }),
        enabled: getAgentApi() !== undefined,
        retry: false,
    });

    if (!state.data || state.data.kind === 'absent') return null;

    return (
        <SettingsNavRow
            label={t('agent.title')}
            hint={t('agent.entryHint')}
            onClick={() => navigate('/settings/agent')}
        />
    );
};
