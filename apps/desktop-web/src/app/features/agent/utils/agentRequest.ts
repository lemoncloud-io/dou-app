import type { TFunction } from 'i18next';

import { getAgentApi, type AgentRequest } from '@chatic/host-web-desktop-shell';

export class AgentRequestError extends Error {
    constructor(
        readonly code: string,
        message: string
    ) {
        super(message);
        this.name = 'AgentRequestError';
    }
}

export const askAgent = async <T>(request: AgentRequest): Promise<T> => {
    const api = getAgentApi();
    if (!api) throw new AgentRequestError('unavailable', 'The shell has no agent API.');
    const result = await api.request(request);
    if (!result.ok) throw new AgentRequestError(result.code, result.message);
    return result.value as T;
};

export const agentLanguage = (language: string | undefined): 'en' | 'ko' => (language?.startsWith('ko') ? 'ko' : 'en');

const SHELL_WORDED = new Set(['not_allowed', 'bad_params']);
const KNOWN_CODES = new Set(['unavailable', 'not_running', 'update_needed', 'register_failed']);

export const agentErrorText = (t: TFunction, error: unknown): string => {
    if (!(error instanceof AgentRequestError)) return t('agent.error.error');
    if (SHELL_WORDED.has(error.code)) return error.message;
    return t(`agent.error.${KNOWN_CODES.has(error.code) ? error.code : 'error'}`);
};
