import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useQuery } from '@tanstack/react-query';

import { Badge, Button, cn } from '@chatic/design-system-primitives';
import type { AgentActivityEntry, AgentRoom } from '@chatic/host-web-desktop-shell';

import { AgentNotice } from '../components/AgentNotice';
import { AGENT_POLL_MS, agentKeys } from '../hooks/agentQueries';
import { useAgentAction } from '../hooks/useAgentAction';
import { agentErrorText, agentLanguage, askAgent } from '../utils/agentRequest';

type Filter = 'all' | AgentActivityEntry['kind'];

const FILTERS: Filter[] = ['all', 'read', 'post', 'screen', 'other'];

export const AgentActivity = () => {
    const { t, i18n } = useTranslation();
    const activity = useQuery({
        queryKey: agentKeys.activity,
        queryFn: () => askAgent<AgentActivityEntry[]>({ action: 'activity' }),
        refetchInterval: AGENT_POLL_MS,
        retry: false,
    });
    const rooms = useQuery({
        queryKey: agentKeys.rooms,
        queryFn: () => askAgent<AgentRoom[]>({ action: 'rooms' }),
        enabled: false,
    });
    const [filter, setFilter] = useState<Filter>('all');
    const { busy, notice, run } = useAgentAction(agentKeys.activity);
    const language = agentLanguage(i18n.language);

    if (activity.isError) {
        return <p className="text-caption text-muted-foreground">{agentErrorText(t, activity.error)}</p>;
    }
    if (!activity.data) return null;

    const roomName = (id: string | undefined): string =>
        rooms.data?.find(room => room.id === id)?.title ?? t('agent.aRoom');
    const sentence = (entry: AgentActivityEntry): string =>
        i18n.exists(`agent.tool.${entry.tool}`)
            ? t(`agent.tool.${entry.tool}`, { room: roomName(entry.room) })
            : t('agent.tool.other', { tool: entry.tool });
    const blocked = (code: string | undefined): string =>
        t('agent.blocked', {
            reason:
                code && i18n.exists(`agent.blocked.${code}`)
                    ? t(`agent.blocked.${code}`)
                    : (code ?? t('agent.blocked.unknown')),
        });

    const entries = [...activity.data].sort((a, b) => b.at - a.at);
    const shown = entries.filter(entry => filter === 'all' || entry.kind === filter);
    const deletable = entries.some(entry => entry.id);

    const remove = (request: { ids: string[] } | { all: true }) =>
        run('deleting activity', async () => {
            const { deleted } = await askAgent<{ deleted: number }>({ action: 'deleteActivity', ...request, language });
            return t(deleted > 0 ? 'agent.activityDeleted' : 'agent.activityGone');
        });

    return (
        <div className="flex flex-col gap-4">
            <p className="text-caption text-muted-foreground">{t('agent.activityLead')}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div role="group" aria-label={t('agent.activityFilter')} className="flex gap-1">
                    {FILTERS.map(key => (
                        <Button
                            key={key}
                            size="sm"
                            variant={filter === key ? 'default' : 'outline'}
                            aria-pressed={filter === key}
                            onClick={() => setFilter(key)}
                        >
                            {t(`agent.filter.${key}`)}
                        </Button>
                    ))}
                </div>
                {deletable && (
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void remove({ all: true })}>
                        {t('agent.activityDeleteAll')}
                    </Button>
                )}
            </div>
            <AgentNotice notice={notice} />
            {shown.length === 0 ? (
                <p className="text-caption text-muted-foreground">{t('agent.noActivity')}</p>
            ) : (
                <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
                    {shown.map((entry, index) => (
                        <li
                            key={entry.id ?? `${entry.at}-${entry.tool}-${index}`}
                            className="flex items-center gap-3 px-4 py-2"
                        >
                            <time
                                dateTime={new Date(entry.at).toISOString()}
                                className="shrink-0 text-caption text-muted-foreground"
                            >
                                {new Date(entry.at).toLocaleString(i18n.language, {
                                    dateStyle: 'short',
                                    timeStyle: 'short',
                                })}
                            </time>
                            <Badge variant={entry.ok ? 'secondary' : 'destructive'}>
                                {t(`agent.badge.${entry.kind}`)}
                            </Badge>
                            <span className={cn('min-w-0 flex-1 text-sm', !entry.ok && 'text-muted-foreground')}>
                                {sentence(entry)}
                                {!entry.ok && <span> · {blocked(entry.error)}</span>}
                            </span>
                            {entry.id && (
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={busy}
                                    aria-label={t('agent.activityDeleteOne', { what: sentence(entry) })}
                                    onClick={() => void remove({ ids: [entry.id as string] })}
                                >
                                    {t('agent.activityDelete')}
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            <p className="text-caption text-muted-foreground">{t('agent.activityNote')}</p>
        </div>
    );
};
