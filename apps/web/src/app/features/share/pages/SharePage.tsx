import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { MOTION_DURATION_MS } from '@chatic/design-system-patterns-mobile';
import { PickedFileStrip } from '@chatic/design-system-chat-mobile';
import { IconSpinner } from '@chatic/design-system-assets/icons';
import { IMAGE_MESSAGE_SLOT_MAX, judgeChatAttachments, type ShellFileRef } from '@chatic/runtime-react';

import { ROUTES } from '../../../routes/paths';
import { PHONE_SENDS } from '../../../utils';
import { DestinationPicker, SHARE_DESTINATION_MAX } from '../components/DestinationPicker';
import { DestinationSender } from '../components/DestinationSender';
import { ShareSheetFooter } from '../components/ShareSheetFooter';
import { ShareSheetFrame } from '../components/ShareSheetFrame';
import { useCurrentCloudName } from '../hooks/useCurrentCloudName';
import { useShareDestinations } from '../hooks/useShareDestinations';
import { useShareIntake } from '../hooks/useShareIntake';
import { useShareSend } from '../hooks/useShareSend';

export const SharePage = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigate();
    const location = useLocation();
    const [params] = useSearchParams();
    const id = params.get('id');
    const state = useShareIntake(id);
    const cloudName = useCurrentCloudName();
    const { destinations, isLoading: isDestinationsLoading } = useShareDestinations();

    const [open, setOpen] = useState(true);
    const leavingRef = useRef(false);
    const leaveTimerRef = useRef<number | undefined>(undefined);
    const hasPrevious = location.key !== 'default';
    const leave = useCallback(() => {
        if (leavingRef.current) return;
        leavingRef.current = true;
        setOpen(false);
        leaveTimerRef.current = window.setTimeout(() => {
            leaveTimerRef.current = undefined;
            if (hasPrevious) navigate(-1);
            else navigate(ROUTES.home, { replace: true });
        }, MOTION_DURATION_MS.slow);
    }, [hasPrevious, navigate]);
    // ratchet-allow useEffect -- a page left another way before the sheet finished closing must not pop the history again
    useEffect(() => () => window.clearTimeout(leaveTimerRef.current), []);

    const { register, send, isSending } = useShareSend(id, { onSentMany: leave });

    const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [message, setMessage] = useState('');

    useEffect(() => {
        if (state.status !== 'empty') return;
        if (id) toast({ title: t('share.nothingToShare') });
        navigate(ROUTES.home, { replace: true });
    }, [state.status, id, navigate, toast, t]);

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
    const selected = selectedIds.flatMap(selectedId => byId.get(selectedId) ?? []);
    const canSend = selected.length > 0 && (accepted.length > 0 || content.length > 0) && !isSending;

    return (
        <div className="h-full bg-background">
            <ShareSheetFrame
                open={open}
                onOpenChange={next => !next && leave()}
                title={t('share.title')}
                subtitle={t('share.subtitle', { cloud: cloudName, max: SHARE_DESTINATION_MAX })}
                trailing={
                    <span className="shrink-0 text-[14px] font-medium tabular-nums text-description">
                        {t('share.count', { count: selected.length, max: SHARE_DESTINATION_MAX })}
                    </span>
                }
                closeLabel={t('share.close')}
                closeDisabled={isSending}
                footer={
                    intake && (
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
                                <>
                                    {intake.text && (
                                        <p className="line-clamp-2 whitespace-pre-wrap break-words rounded-2xl bg-muted px-3 py-2 text-[14px] text-foreground">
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
                                        <p className="text-[13px] text-description">
                                            {t('share.notSent', { names: notSent.join(', ') })}
                                        </p>
                                    )}
                                </>
                            }
                        />
                    )
                }
            >
                {state.status === 'loading' && (
                    <div
                        className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-description"
                        role="status"
                    >
                        <IconSpinner className="size-6 animate-spin" />
                        <p className="text-[14px]">{t('share.preparing')}</p>
                    </div>
                )}

                {state.status === 'error' && (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                        <p className="text-[15px] text-foreground">{t('share.loadFailed')}</p>
                        <button
                            type="button"
                            onClick={state.retry}
                            disabled={state.retrying}
                            className="flex items-center gap-2 rounded-full bg-muted px-4 py-2 text-[14px] font-medium text-foreground disabled:opacity-60"
                        >
                            {state.retrying && <IconSpinner className="size-4 animate-spin" />}
                            {t('share.retry')}
                        </button>
                    </div>
                )}

                {intake && (
                    <DestinationPicker
                        destinations={destinations}
                        isLoading={isDestinationsLoading}
                        selected={selectedIds}
                        onChange={setSelectedIds}
                        max={SHARE_DESTINATION_MAX}
                        disabled={isSending}
                    />
                )}
            </ShareSheetFrame>

            {selected.map(destination => (
                <DestinationSender
                    key={`${destination.cid}/${destination.id}`}
                    destination={destination}
                    register={register}
                />
            ))}
        </div>
    );
};
