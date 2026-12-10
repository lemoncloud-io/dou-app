import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { Button, Input } from '@chatic/design-system-primitives';
import type { AgentRoom, AgentSettings, AgentTier } from '@chatic/host-web-desktop-shell';

import { useAuthorNames, useKnownChannelsStore } from '../../../shared';
import { AgentNotice } from '../components/AgentNotice';
import { AgentRoomChecks } from '../components/AgentRoomChecks';
import { AGENT_POLL_MS, agentKeys } from '../hooks/agentQueries';
import { useAgentAction } from '../hooks/useAgentAction';
import { agentErrorText, agentLanguage, askAgent } from '../utils/agentRequest';
import {
    canRead,
    changeOf,
    draftOf,
    limitProblem,
    PER_HOUR_MAX,
    PER_MINUTE_MAX,
    toggled,
    type PermissionDraft,
} from '../utils/permissionDraft';

const TIERS: AgentTier[] = ['off', 'read', 'write', 'full'];
const SELF_ROOM_TITLE = '#self';

export const AgentPermissions = () => {
    const { t, i18n } = useTranslation();
    const queryClient = useQueryClient();
    const settings = useQuery({
        queryKey: agentKeys.settings,
        queryFn: () => askAgent<AgentSettings>({ action: 'settings' }),
        refetchInterval: AGENT_POLL_MS,
        retry: false,
    });
    const rooms = useQuery({
        queryKey: agentKeys.rooms,
        queryFn: () => askAgent<AgentRoom[]>({ action: 'rooms' }),
        enabled: settings.data !== undefined && settings.data.tier !== 'off',
        staleTime: Infinity,
        gcTime: 0,
        refetchOnWindowFocus: false,
        retry: false,
    });
    const knownByCloud = useKnownChannelsStore(s => s.byCloud);
    const known = useMemo(
        () =>
            new Map(
                Object.values(knownByCloud).flatMap(cloud => Object.values(cloud).map(row => [row.channelId, row]))
            ),
        [knownByCloud]
    );
    const peerIds = useMemo(
        () => (rooms.data ?? []).flatMap(room => known.get(room.id)?.peerId ?? []),
        [rooms.data, known]
    );
    const peerNames = useAuthorNames(peerIds);
    const [draft, setDraft] = useState<PermissionDraft | null>(null);
    const { busy: saving, notice, clearNotice, run } = useAgentAction();

    if (settings.isError && !draft) {
        return <p className="text-caption text-muted-foreground">{agentErrorText(t, settings.error)}</p>;
    }
    if (!settings.data) return null;

    const form = draft ?? draftOf(settings.data);
    const edit = (patch: Partial<PermissionDraft>) => {
        clearNotice();
        setDraft({ ...form, ...patch });
    };
    const problem = limitProblem(form);
    const writable = form.tier === 'write' || form.tier === 'full';
    const roomLabel = (room: AgentRoom): string => {
        const row = known.get(room.id);
        if (row?.self || room.title === SELF_ROOM_TITLE) return t('dm.you');
        return room.title || (row?.peerId && peerNames.get(row.peerId)) || row?.name || t('agent.untitledRoom');
    };
    const roomList = (rooms.data ?? []).map(room => ({ id: room.id, title: roomLabel(room) }));
    const readableRooms = roomList.filter(room => canRead(form, room.id));

    const save = () =>
        run('saving the permissions', async () => {
            const after = await askAgent<AgentSettings>({
                action: 'saveSettings',
                settings: changeOf(form),
                language: agentLanguage(i18n.language),
            });
            queryClient.setQueryData(agentKeys.settings, after);
            setDraft(null);
            return t('agent.saved');
        });

    const roomsBody = (
        picked: string[],
        list: AgentRoom[],
        disabled: boolean,
        onToggle: (id: string, on: boolean) => void
    ) => {
        if (rooms.isError || (!rooms.data && settings.data?.tier === 'off')) {
            return <p className="pl-6 text-caption text-muted-foreground">{t('agent.roomsUnavailable')}</p>;
        }
        if (!rooms.data) return null;
        if (list.length === 0) return <p className="pl-6 text-caption text-muted-foreground">{t('agent.noRooms')}</p>;
        return <AgentRoomChecks rooms={list} picked={picked} disabled={disabled} onToggle={onToggle} />;
    };

    return (
        <div className="flex flex-col gap-6">
            <p className="text-caption text-muted-foreground">{t('agent.permissionsLead')}</p>

            <fieldset className="flex flex-col gap-2">
                <legend className="font-medium text-foreground">{t('agent.accessTitle')}</legend>
                <p className="text-caption text-muted-foreground">{t('agent.accessHelp')}</p>
                {TIERS.map(tier => (
                    <label key={tier} className="flex items-center gap-2 text-sm">
                        <input
                            type="radio"
                            name="agent-access"
                            checked={form.tier === tier}
                            onChange={() => edit({ tier })}
                        />
                        {t(`agent.access.${tier}`)}
                    </label>
                ))}
            </fieldset>

            <fieldset className="flex flex-col gap-2">
                <legend className="font-medium text-foreground">{t('agent.readRooms')}</legend>
                <p className="text-caption text-muted-foreground">{t('agent.readRoomsHelp')}</p>
                <label className="flex items-center gap-2 text-sm">
                    <input
                        type="radio"
                        name="agent-read-scope"
                        checked={form.readEvery}
                        onChange={() => edit({ readEvery: true })}
                    />
                    {t('agent.everyRoom')}
                </label>
                <label className="flex items-center gap-2 text-sm">
                    <input
                        type="radio"
                        name="agent-read-scope"
                        checked={!form.readEvery}
                        onChange={() => edit({ readEvery: false })}
                    />
                    {t('agent.pickedRooms')}
                </label>
                {!form.readEvery &&
                    roomsBody(form.allowRooms, roomList, false, (id, on) =>
                        edit({ allowRooms: toggled(form.allowRooms, id, on) })
                    )}
            </fieldset>

            {writable && (
                <fieldset className="flex flex-col gap-2">
                    <legend className="font-medium text-foreground">{t('agent.writeRooms')}</legend>
                    <p className="text-caption text-muted-foreground">{t('agent.writeRoomsHelp')}</p>
                    <label className="flex items-center gap-2 text-sm">
                        <input
                            type="checkbox"
                            checked={form.writeEvery}
                            onChange={event => edit({ writeEvery: event.target.checked })}
                        />
                        {t('agent.everyReadableRoom')}
                    </label>
                    {!form.writeEvery &&
                        roomsBody(form.writeRooms, readableRooms, false, (id, on) =>
                            edit({ writeRooms: toggled(form.writeRooms, id, on) })
                        )}
                </fieldset>
            )}

            <details className="flex flex-col gap-2">
                <summary className="cursor-pointer text-sm font-medium text-foreground">{t('agent.more')}</summary>
                <p className="mt-2 text-caption text-muted-foreground">{t('agent.speedHelp')}</p>
                <div className="mt-2 flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-2 text-sm">
                        {t('agent.perMinute', { max: PER_MINUTE_MAX })}
                        <Input
                            type="number"
                            min={1}
                            max={PER_MINUTE_MAX}
                            className="w-24"
                            value={form.perMinute}
                            onChange={event => edit({ perMinute: event.target.value })}
                        />
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                        {t('agent.perHour', { max: PER_HOUR_MAX })}
                        <Input
                            type="number"
                            min={1}
                            max={PER_HOUR_MAX}
                            className="w-28"
                            value={form.perHour}
                            onChange={event => edit({ perHour: event.target.value })}
                        />
                    </label>
                </div>
            </details>

            {problem && (
                <p role="alert" className="text-caption text-destructive">
                    {t(problem === 'order' ? 'agent.limitOrder' : 'agent.limitInvalid')}
                </p>
            )}
            <AgentNotice notice={notice} />

            <div className="sticky bottom-0 flex justify-end gap-2 border-t border-border bg-background py-3">
                <Button
                    variant="outline"
                    disabled={!draft || saving}
                    onClick={() => {
                        setDraft(null);
                        clearNotice();
                    }}
                >
                    {t('agent.revert')}
                </Button>
                <Button disabled={!draft || saving || problem !== null} onClick={() => void save()}>
                    {t('agent.save')}
                </Button>
            </div>
        </div>
    );
};
