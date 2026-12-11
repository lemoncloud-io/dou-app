import { useTranslation } from 'react-i18next';

import { useQuery } from '@tanstack/react-query';

import { Button } from '@chatic/design-system-primitives';
import type {
    AgentConnectResult,
    AgentConnectors,
    AgentEngineState,
    AgentSettings,
    AgentTarget,
} from '@chatic/host-web-desktop-shell';

import { AgentClientCard } from '../components/AgentClientCard';
import { AgentNotice } from '../components/AgentNotice';
import { AgentStatusLine, type AgentTone } from '../components/AgentStatusLine';
import { AGENT_POLL_MS, agentKeys } from '../hooks/agentQueries';
import { useAgentAction } from '../hooks/useAgentAction';
import { AgentRequestError, agentErrorText, agentLanguage, askAgent } from '../utils/agentRequest';
import { engineReasonKey } from '../utils/engineReason';

interface ConnectionView {
    state: AgentEngineState;
    connectors: AgentConnectors | null;
    settings: AgentSettings | null;
}

const loadConnection = async (): Promise<ConnectionView> => {
    const state = await askAgent<AgentEngineState>({ action: 'state' });
    if (state.kind !== 'serving') return { state, connectors: null, settings: null };
    const [connectors, settings] = await Promise.all([
        askAgent<AgentConnectors>({ action: 'connectors' }),
        askAgent<AgentSettings>({ action: 'settings' }),
    ]);
    return { state, connectors, settings };
};

const readyKey = ({ tier, allowRooms, writeRooms }: AgentSettings): string => {
    const readsEvery = allowRooms.includes('*');
    if (tier === 'read') return `agent.status.ready.read.${readsEvery ? 'every' : 'picked'}`;
    const postsEvery = readsEvery && (writeRooms === undefined || writeRooms.includes('*'));
    return `agent.status.ready.${tier}.${postsEvery ? 'every' : 'picked'}`;
};

const CONNECTED_KEY: Record<AgentTarget, string> = {
    'claude-code': 'agent.connected',
    'claude-desktop': 'agent.connectedDesktop',
    codex: 'agent.connectedCodex',
};

const CONNECTOR_FIELDS = ['claudeCode', 'claudeDesktop', 'codex'] as const;

interface Status {
    tone: AgentTone;
    title: string;
    what?: string;
    needsAccess?: boolean;
}

interface AgentConnectionProps {
    onOpenPermissions?: () => void;
}

export const AgentConnection = ({ onOpenPermissions }: AgentConnectionProps) => {
    const { t, i18n } = useTranslation();
    const connection = useQuery({
        queryKey: agentKeys.connection,
        queryFn: loadConnection,
        refetchInterval: AGENT_POLL_MS,
        retry: false,
    });
    const { busy, notice, run } = useAgentAction();
    const language = agentLanguage(i18n.language);
    const view = connection.isError ? null : (connection.data ?? null);

    const connect = (target: AgentTarget) =>
        run('connecting a Claude app', async () => {
            let result = await askAgent<AgentConnectResult>({ action: 'connect', target, language });
            if ('conflict' in result) {
                result = await askAgent<AgentConnectResult>({ action: 'connect', target, replace: true, language });
            }
            if (!('connected' in result)) throw new AgentRequestError('error', 'The engine kept the other profile.');
            if (result.permissionsFailed) return t('agent.permissionsFailed');
            return t(CONNECTED_KEY[target], { name: result.name });
        });

    const disconnect = (target: AgentTarget) =>
        run('disconnecting a Claude app', async () => {
            await askAgent({ action: 'disconnect', target });
            return t('agent.disconnected');
        });

    const copyCommand = () =>
        run('copying the command', async () => {
            await askAgent({ action: 'copyCommand' });
            return t('agent.copied');
        });

    const status = ((): Status | null => {
        if (connection.isError) {
            const code = connection.error instanceof AgentRequestError ? connection.error.code : 'error';
            if (code === 'not_running') {
                return { tone: 'bad', title: t('agent.status.off'), what: t('agent.status.offWhat') };
            }
            return { tone: 'bad', title: agentErrorText(t, connection.error) };
        }
        if (!view) return null;
        const { state, connectors, settings } = view;
        if (state.kind === 'absent') return { tone: 'bad', title: t('agent.unavailable') };
        if (state.kind === 'starting') {
            return { tone: 'warn', title: t('agent.status.starting'), what: t('agent.status.startingWhat') };
        }
        if (state.kind === 'page') {
            return { tone: 'bad', title: t('agent.status.page'), what: t(engineReasonKey(state.reason)) };
        }
        if (!connectors || !CONNECTOR_FIELDS.some(field => connectors[field] === 'registered')) {
            return { tone: 'warn', title: t('agent.status.needClaude'), what: t('agent.status.needClaudeWhat') };
        }
        if (!settings || settings.tier === 'off') {
            return {
                tone: 'warn',
                title: t('agent.status.needAccess'),
                what: t('agent.status.needAccessWhat'),
                needsAccess: true,
            };
        }
        return { tone: 'ok', title: t('agent.status.ready'), what: t(readyKey(settings)) };
    })();

    const connectors = view?.connectors ?? null;

    return (
        <div className="flex flex-col gap-4">
            <p className="text-caption text-muted-foreground">{t('agent.connectionLead')}</p>
            {status && (
                <AgentStatusLine
                    tone={status.tone}
                    title={status.title}
                    what={status.what}
                    action={
                        status.needsAccess && onOpenPermissions ? (
                            <Button size="sm" variant="outline" onClick={onOpenPermissions}>
                                {t('agent.setAccess')}
                            </Button>
                        ) : null
                    }
                />
            )}
            <AgentNotice notice={notice} />
            {connectors ? (
                <>
                    <AgentClientCard
                        target="claude-code"
                        title={t('agent.client.code')}
                        lead={t('agent.client.codeLead')}
                        status={connectors.claudeCode}
                        busy={busy}
                        onConnect={() => void connect('claude-code')}
                        onDisconnect={() => void disconnect('claude-code')}
                        onCopyCommand={() => void copyCommand()}
                    />
                    <AgentClientCard
                        target="claude-desktop"
                        title={t('agent.client.desktop')}
                        lead={t('agent.client.desktopLead')}
                        status={connectors.claudeDesktop}
                        busy={busy}
                        onConnect={() => void connect('claude-desktop')}
                        onDisconnect={() => void disconnect('claude-desktop')}
                    />
                    <AgentClientCard
                        target="codex"
                        title={t('agent.client.codex')}
                        lead={t('agent.client.codexLead')}
                        status={connectors.codex}
                        busy={busy}
                        onConnect={() => void connect('codex')}
                        onDisconnect={() => void disconnect('codex')}
                    />
                </>
            ) : (
                view && <p className="text-caption text-muted-foreground">{t('agent.engineDown')}</p>
            )}
        </div>
    );
};
