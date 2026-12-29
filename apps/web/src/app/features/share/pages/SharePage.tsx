import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { MOTION_DURATION_MS } from '@chatic/design-system-patterns-mobile';
import { PickedFileStrip } from '@chatic/design-system-chat-mobile';
import { IconChevronDown, IconSpinner } from '@chatic/design-system-assets/icons';
import { IMAGE_MESSAGE_SLOT_MAX, judgeChatAttachments, type ShellFileRef } from '@chatic/runtime-react';

import { PHONE_SENDS } from '../../../utils';
import { DestinationPicker, SHARE_DESTINATION_MAX } from '../components/DestinationPicker';
import { DestinationSender } from '../components/DestinationSender';
import { ShareSheetFooter } from '../components/ShareSheetFooter';
import { ShareScopeSheet } from '../components/ShareScopeSheet';
import { ShareSheetFrame } from '../components/ShareSheetFrame';
import { useCurrentScopeName } from '../hooks/useCurrentScopeName';
import { useShareDestinations } from '../hooks/useShareDestinations';
import { useShareIntake } from '../hooks/useShareIntake';
import { useShareSend } from '../hooks/useShareSend';
import type { ShareHandoff } from '../lib/shareHandoff';

interface SharePageProps {
    handoff: ShareHandoff;
    onLeave: () => void;
}

export const SharePage = ({ handoff, onLeave }: SharePageProps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const { id } = handoff;
    const state = useShareIntake(id);
    const scopeName = useCurrentScopeName();
    const [isScopeOpen, setIsScopeOpen] = useState(false);
    const { destinations, isLoading: isDestinationsLoading } = useShareDestinations();

    const [open, setOpen] = useState(true);
    const leavingRef = useRef(false);
    const leaveTimerRef = useRef<number | undefined>(undefined);
    const leave = useCallback(() => {
        if (leavingRef.current) return;
        leavingRef.current = true;
        setOpen(false);
        leaveTimerRef.current = window.setTimeout(() => {
            leaveTimerRef.current = undefined;
            onLeave();
        }, MOTION_DURATION_MS.slow);
    }, [onLeave]);
    // ratchet-allow useEffect -- a sheet unmounted before it finished closing must not report a late leave
    useEffect(() => () => window.clearTimeout(leaveTimerRef.current), []);

    const { register, send, isSending } = useShareSend(id, { onSent: leave });

    const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
    const [pickedIds, setPickedIds] = useState<string[] | null>(null);
    const [message, setMessage] = useState('');

    useEffect(() => {
        if (state.status !== 'empty') return;
        if (id) toast({ title: t('share.nothingToShare') });
        onLeave();
    }, [state.status, id, onLeave, toast, t]);

    const intake = state.status === 'ready' ? state.intake : null;
    const items = useMemo<ShellFileRef[]>(
        () => (intake ? intake.items.filter(item => !removed.has(item.uri)) : []),
        [intake, removed]
    );
    const { accepted, rejected } = useMemo(
        () => judgeChatAttachments(items, IMAGE_MESSAGE_SLOT_MAX, PHONE_SENDS),
        [items]
    );
    const notSent = [...(intake?.refused ?? []).map(item => item.name), ...rejected.map(({ item }) => item.name)];
    const content = [message.trim(), intake?.text].filter(Boolean).join('\n');

    const byId = useMemo(() => new Map(destinations.map(destination => [destination.id, destination])), [destinations]);
    const sentIds = useMemo(() => handoff.sent.filter(room => byId.has(room)), [handoff.sent, byId]);
    const selectedIds = pickedIds ?? handoff.to.filter(room => byId.has(room)).slice(0, SHARE_DESTINATION_MAX);
    const selected = selectedIds.flatMap(selectedId => byId.get(selectedId) ?? []);
    const handoffNote = handoff.reason && t(`share.handoff.${handoff.reason}`);
    const canSend = !!intake && selected.length > 0 && (accepted.length > 0 || content.length > 0) && !isSending;

    return (
        <>
            <ShareSheetFrame
                open={open}
                onOpenChange={next => !next && leave()}
                title={t('share.title')}
                subtitle={
                    <button
                        type="button"
                        onClick={() => setIsScopeOpen(true)}
                        disabled={isSending}
                        aria-label={t('share.scope.change', { scope: scopeName })}
                        className="flex max-w-full items-center gap-1 font-medium text-foreground disabled:opacity-60"
                    >
                        <span className="truncate">{scopeName}</span>
                        <IconChevronDown className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                }
                trailing={
                    <span className="shrink-0 text-footnote font-medium tabular-nums text-muted-foreground">
                        {t('share.count', { count: selected.length, max: SHARE_DESTINATION_MAX })}
                    </span>
                }
                closeLabel={t('share.close')}
                closeDisabled={isSending}
                footer={
                    (intake || state.status === 'loading') && (
                        <ShareSheetFooter
                            value={message}
                            onChange={setMessage}
                            placeholder={t('share.messagePlaceholder')}
                            sendLabel={
                                selected.length > 0 ? t('share.sendTo', { count: selected.length }) : t('share.send')
                            }
                            canSend={canSend}
                            isSending={isSending}
                            onSend={() => void send({ destinations: selected, files: accepted, content })}
                            attachments={
                                intake ? (
                                    <>
                                        {intake.text && (
                                            <p className="line-clamp-2 whitespace-pre-wrap break-words rounded-2xl bg-muted px-3 py-2 text-footnote text-foreground">
                                                {intake.text}
                                            </p>
                                        )}
                                        <PickedFileStrip
                                            files={accepted.map(item => ({
                                                id: item.uri,
                                                name: item.name,
                                                size: item.size,
                                            }))}
                                            onRemove={uri => setRemoved(prev => new Set(prev).add(uri))}
                                            removeLabel={name => t('chat.attach.removeFile', { name })}
                                            label={t('share.title')}
                                        />
                                        {notSent.length > 0 && (
                                            <p className="text-caption text-muted-foreground">
                                                {t('share.notSent', { names: notSent.join(', ') })}
                                            </p>
                                        )}
                                    </>
                                ) : (
                                    <div
                                        role="status"
                                        className="flex items-center gap-2 text-footnote text-muted-foreground"
                                    >
                                        <IconSpinner className="size-4 animate-spin" />
                                        {t('share.preparing')}
                                    </div>
                                )
                            }
                        />
                    )
                }
            >
                {handoffNote && (
                    <p
                        role="status"
                        className="mx-4 mb-1 mt-1 rounded-xl bg-muted px-3 py-2 text-footnote leading-5 text-foreground"
                    >
                        {handoffNote}
                    </p>
                )}

                {state.status === 'error' && (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                        <p className="text-callout text-foreground">{t('share.loadFailed')}</p>
                        <button
                            type="button"
                            onClick={state.retry}
                            disabled={state.retrying}
                            className="flex items-center gap-2 rounded-full bg-muted px-4 py-2 text-footnote font-medium text-foreground disabled:opacity-60"
                        >
                            {state.retrying && <IconSpinner className="size-4 animate-spin" />}
                            {t('share.retry')}
                        </button>
                    </div>
                )}

                {(intake || state.status === 'loading') && (
                    <DestinationPicker
                        destinations={destinations}
                        isLoading={isDestinationsLoading}
                        selected={selectedIds}
                        sent={sentIds}
                        onChange={setPickedIds}
                        max={SHARE_DESTINATION_MAX}
                        disabled={isSending}
                    />
                )}
            </ShareSheetFrame>

            <ShareScopeSheet open={isScopeOpen} onOpenChange={setIsScopeOpen} />

            {selected.map(destination => (
                <DestinationSender
                    key={`${destination.cid}/${destination.id}`}
                    destination={destination}
                    register={register}
                />
            ))}
        </>
    );
};
