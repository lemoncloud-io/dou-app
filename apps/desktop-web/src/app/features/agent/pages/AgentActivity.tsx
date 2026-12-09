import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { Badge, Button, cn } from '@chatic/design-system-primitives';
import type { AgentActivityEntry, AgentRoom } from '@chatic/host-web-desktop-shell';

import { AGENT_POLL_MS, agentKeys } from '../hooks/agentQueries';
import { agentErrorText, agentLanguage, askAgent } from '../utils/agentRequest';

type Filter = 'all' | AgentActivityEntry['kind'];

const FILTERS: Filter[] = ['all', 'read', 'post', 'screen', 'other'];

const ROOM_TOOLS = new Set([
    'messages_read',
    'thread_read',
    'room_members',
    'message_send',
    'thread_reply',
    'mention_send',
    'reaction_set',
]);

const KNOWN_TOOLS = new Set([
    ...ROOM_TOOLS,
    'rooms_list',
    'clouds_list',
    'messages_search',
    'unread_digest',
    'events_list',
    'events_wait',
    'settings_get',
    'settings_update',
    'screenshot',
    'app_reload',
    'app_source',
    'logs_tail',
    'mini_app_open',
    'mini_app_list',
    'mini_app_close',
    'socket_events',
]);

const KNOWN_BLOCKS = new Set([
    'not_allowed',
    'tier_read_only',
    'rate_limited',
    'bad_params',
    'shell_unavailable',
    'shell_timeout',
]);

export const AgentActivity = () => {
    const { t, i18n } = useTranslation();
    const queryClient = useQueryClient();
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
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<{ failed: boolean; text: string } | null>(null);
    const language = agentLanguage(i18n.language);

    if (activity.isError) {
        return <p className="text-caption text-muted-foreground">{agentErrorText(t, activity.error)}</p>;
    }
    if (!activity.data) return null;

    const roomName = (id: string | undefined): string =>
        rooms.data?.find(room => room.id === id)?.title ?? t('agent.aRoom');
    const sentence = (entry: AgentActivityEntry): string =>
        KNOWN_TOOLS.has(entry.tool)
            ? t(`agent.tool.${entry.tool}`, { room: ROOM_TOOLS.has(entry.tool) ? roomName(entry.room) : '' })
            : t('agent.tool.other', { tool: entry.tool });
    const blocked = (code: string | undefined): string =>
        t('agent.blocked', {
            reason: code && KNOWN_BLOCKS.has(code) ? t(`agent.blocked.${code}`) : (code ?? t('agent.blocked.unknown')),
        });

    const entries = [...activity.data].sort((a, b) => b.at - a.at);
    const shown = entries.filter(entry => filter === 'all' || entry.kind === filter);
    const deletable = entries.some(entry => entry.id);

    const remove = async (request: { ids: string[] } | { all: true }) => {
        setBusy(true);
        setNotice(null);
        try {
            const { deleted } = await askAgent<{ deleted: number }>({ action: 'deleteActivity', ...request, language });
            setNotice({ failed: false, text: t(deleted > 0 ? 'agent.activityDeleted' : 'agent.activityGone') });
        } catch (failure) {
            console.error('[agent] deleting activity failed', failure);
            setNotice({ failed: true, text: agentErrorText(t, failure) });
        } finally {
            setBusy(false);
            void queryClient.invalidateQueries({ queryKey: agentKeys.activity });
        }
    };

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
            {notice && (
                <p
                    role={notice.failed ? 'alert' : undefined}
                    className={notice.failed ? 'text-caption text-destructive' : 'text-caption text-muted-foreground'}
                >
                    {notice.text}
                </p>
            )}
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
