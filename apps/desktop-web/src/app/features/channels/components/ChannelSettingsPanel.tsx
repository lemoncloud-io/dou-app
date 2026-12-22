import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Search, X } from 'lucide-react';

import type { DomainChannel } from '@chatic/runtime-react';
import { cn, Button, Input } from '@chatic/design-system-primitives';
import { useCopyToClipboard, PANE_HEADER, PANEL_TITLE } from '@chatic/design-system-components-desktop';

import {
    displayName,
    isDmChannel,
    isSelfChannel,
    ResizablePanel,
    useChannelNotifyChange,
    useSelectedChannelStore,
    radioGroupOptions,
} from '../../../shared';
import type { ChannelMember } from '../hooks';
import { useChannelActions } from '../hooks';
import { useChannelSettingsStore } from '../stores';
import { isChannelOwner, normalizeChannelDesc } from '../utils';
import { ChannelActionDialogs } from './ChannelActionDialogs';
import { ChannelWebhooksSection } from './ChannelWebhooksSection';
import { MemberList } from './MemberList';

const MEMBER_SEARCH_THRESHOLD = 5;

interface ChannelSettingsPanelProps {
    channel: DomainChannel | undefined;
    myUid: string | null;
    members: ChannelMember[];
    membersLoading: boolean;
    membersError: Error | null;
    membersSyncError?: Error | null;
    onRetryMembers?: () => void;
}

export const ChannelSettingsPanel = ({
    channel,
    myUid,
    members,
    membersLoading,
    membersError,
    membersSyncError = null,
    onRetryMembers,
}: ChannelSettingsPanelProps) => {
    const { t } = useTranslation();
    const close = useChannelSettingsStore(s => s.close);
    const focus = useChannelSettingsStore(s => s.focus);
    const membersHeadingRef = useRef<HTMLHeadingElement>(null);
    const closeIfOpenFor = useChannelSettingsStore(s => s.closeIfOpenFor);
    const clearIfOpen = useSelectedChannelStore(s => s.clearIfOpen);
    const [idCopied, copyId] = useCopyToClipboard();

    const channelId = channel?.id ?? null;
    const isOwner = isChannelOwner(channel, myUid);

    const memberCount = members.length || channel?.memberNo || 0;

    useEffect(() => {
        if (focus !== 'members') return;
        membersHeadingRef.current?.scrollIntoView?.({ block: 'start' });
        membersHeadingRef.current?.focus({ preventScroll: true });
    }, [focus, channelId]);

    const [memberQuery, setMemberQuery] = useState('');
    const showMemberSearch = members.length > MEMBER_SEARCH_THRESHOLD;
    const filteredMembers = useMemo(() => {
        const q = memberQuery.trim().toLowerCase();
        if (!q) return members;
        return members.filter(m => displayName(m).toLowerCase().includes(q));
    }, [members, memberQuery]);
    const noMatches = memberQuery.trim().length > 0 && filteredMembers.length === 0;

    const actions = useChannelActions(channelId, {
        onRemoved: () => {
            closeIfOpenFor(channelId);
            clearIfOpen(channelId);
        },
        resolveMemberName: userId => members.find(m => m.id === userId)?.name ?? '',
    });
    const { openDialog, openKick, kickTarget } = actions;

    const { notifyMode, notifyModes, onNotifyChange } = useChannelNotifyChange(channel, myUid);

    if (!channel || !channelId) return null;

    const kickName = members.find(m => m.id === kickTarget)?.name ?? '';

    const notifyProps = radioGroupOptions(notifyModes, notifyMode, onNotifyChange);
    const showId = !isDmChannel(channel) && !isSelfChannel(channel);
    const desc = normalizeChannelDesc(channel.desc);
    const showDesc = showId && (desc.length > 0 || isOwner);

    return (
        <ResizablePanel
            storageKey={'chatic.channelSettingsPanel.width'}
            resizeLabel={t('channels.settings.resize')}
            label={t('channels.settings.title')}
            onClose={close}
            className="bg-elevated"
        >
            <header className={`${PANE_HEADER} px-4`}>
                <span className={PANEL_TITLE}>{t('channels.settings.title')}</span>
                <button
                    type="button"
                    aria-label={t('channels.settings.close')}
                    onClick={close}
                    className="focus-ring tactile flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                    <X size={18} />
                </button>
            </header>

            <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4">
                <section className="flex flex-col gap-2">
                    <h3 className="text-overline text-muted-foreground">{t('channels.settings.nameSection')}</h3>
                    <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2 text-heading text-foreground">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-muted text-micro font-bold text-label">
                                #
                            </span>
                            <span className="truncate">{channel.name ?? channelId}</span>
                        </span>
                        {isOwner && (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="focus-ring tactile transition-colors"
                                onClick={() => openDialog('rename')}
                            >
                                {t('channels.settings.rename')}
                            </Button>
                        )}
                    </div>
                </section>

                {showDesc && (
                    <section className="flex flex-col gap-2">
                        <h3 className="text-overline text-muted-foreground">
                            {t('channels.settings.descriptionSection')}
                        </h3>
                        {desc && <p className="whitespace-pre-line break-words text-callout text-foreground">{desc}</p>}
                        {isOwner && (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="focus-ring tactile self-start transition-colors"
                                onClick={() => openDialog('description')}
                            >
                                {desc ? t('channels.description.edit') : t('channels.description.add')}
                            </Button>
                        )}
                    </section>
                )}

                <section className="flex flex-col gap-2 border-t border-hairline pt-4">
                    <h3
                        ref={membersHeadingRef}
                        tabIndex={-1}
                        className="text-overline text-muted-foreground outline-none"
                    >
                        {t('channels.settings.membersSection')} · <span className="tabular-nums">{memberCount}</span>
                    </h3>
                    {showMemberSearch && (
                        <div className="relative">
                            <Search
                                size={14}
                                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                            />
                            <Input
                                value={memberQuery}
                                onChange={e => setMemberQuery(e.target.value)}
                                placeholder={t('channels.members.search')}
                                aria-label={t('channels.members.search')}
                                className="focus-ring h-9 border-hairline bg-well pl-8 text-callout shadow-well"
                            />
                        </div>
                    )}
                    {noMatches ? (
                        <p className="px-2 py-2 text-callout text-muted-foreground">
                            {t('channels.members.noMatches')}
                        </p>
                    ) : (
                        <MemberList
                            members={filteredMembers}
                            isLoading={membersLoading}
                            error={membersError}
                            syncError={membersSyncError}
                            onRetry={onRetryMembers}
                            myUid={myUid}
                            canKick={isOwner}
                            onKick={openKick}
                        />
                    )}
                    <Button
                        variant="outline"
                        size="sm"
                        className="focus-ring tactile transition-colors"
                        onClick={() => openDialog('add-members')}
                    >
                        {t('channels.addMembers.open')}
                    </Button>
                </section>

                <section className="flex flex-col gap-2 border-t border-hairline pt-4">
                    <h3 className="text-overline text-muted-foreground">{t('channels.settings.notifications')}</h3>
                    <div
                        role="radiogroup"
                        aria-label={t('channels.settings.notifications')}
                        className="flex rounded-lg border border-hairline bg-well p-0.5"
                    >
                        {notifyModes.map(mode => (
                            <button
                                key={mode}
                                type="button"
                                {...notifyProps(mode)}
                                className={cn(
                                    'focus-ring tactile flex-1 rounded-md px-2 py-1.5 text-caption font-medium transition-colors ease-tactile',
                                    notifyMode === mode
                                        ? 'bg-elevated text-foreground shadow-raised'
                                        : 'text-muted-foreground hover:text-foreground'
                                )}
                            >
                                {t(`channels.settings.notify.${mode}`)}
                            </button>
                        ))}
                    </div>
                </section>

                {showId && (
                    <section className="flex flex-col gap-2 border-t border-hairline pt-4">
                        <h3 className="text-overline text-muted-foreground">{t('channels.settings.idSection')}</h3>
                        <div className="flex items-center justify-between gap-2">
                            <span className="min-w-0 select-all truncate font-mono text-callout text-foreground">
                                {channelId}
                            </span>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="focus-ring tactile shrink-0 text-primary-ink transition-colors"
                                onClick={() => copyId(channelId)}
                            >
                                {idCopied ? t('channels.settings.idCopied') : t('channels.settings.copyId')}
                            </Button>
                        </div>
                        <p className="text-caption text-muted-foreground">{t('channels.settings.idHint')}</p>
                    </section>
                )}

                {isOwner && showId && <ChannelWebhooksSection channelId={channelId} />}

                <section className="flex flex-col gap-2 border-t border-hairline pt-4">
                    <h3 className="text-overline text-muted-foreground">{t('channels.settings.danger')}</h3>
                    <Button
                        variant="outline"
                        size="sm"
                        className="focus-ring tactile justify-start transition-colors"
                        onClick={() => openDialog('leave')}
                    >
                        {t('channels.settings.leave')}
                    </Button>
                    {isOwner && (
                        <Button
                            variant="outline"
                            size="sm"
                            className="focus-ring tactile justify-start border-destructive/40 text-destructive transition-colors hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => openDialog('delete')}
                        >
                            {t('channels.settings.delete')}
                        </Button>
                    )}
                </section>
            </div>

            <ChannelActionDialogs
                channelId={channelId}
                channelName={channel.name ?? ''}
                channelDesc={channel.desc ?? ''}
                kickName={kickName}
                actions={actions}
            />
        </ResizablePanel>
    );
};
