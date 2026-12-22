import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { ToastAction } from '@chatic/design-system-primitives/components/ui/toast';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { ROUTES } from '../../../routes/paths';
import type { ClientChatView } from '../../channels/types';
import { resendableAttachments } from '../../channels/utils/messageActions';
import { chatPlainText } from '../../channels/utils/messagePlainText';
import { useCurrentCloudName } from '../hooks/useCurrentCloudName';
import { useMessageShare, type MessageShareDeps } from '../hooks/useMessageShare';
import { useShareDestinations, type ShareDestination } from '../hooks/useShareDestinations';
import { planMessageShare } from '../lib/messageShare';
import { DestinationPicker, SHARE_DESTINATION_MAX } from './DestinationPicker';
import { DestinationSender } from './DestinationSender';
import { ShareSheetFooter } from './ShareSheetFooter';
import { ShareSheetFrame } from './ShareSheetFrame';

const PREVIEW_THUMBS = 4;

export type SharedMessage = Pick<
    ClientChatView,
    'id' | 'cid' | 'content' | 'stereo' | 'upload$$' | 'chatNo' | 'hidden' | 'ownerName' | 'timestamp'
>;

interface MessageShareSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    message: SharedMessage | null;
    authorName?: string;
    placeId?: string | null;
    roomTitle: string;
    formatTime: (date: Date) => string;
    deps?: MessageShareDeps;
}

export const MessageShareSheet = ({
    open,
    onOpenChange,
    message,
    authorName,
    placeId,
    roomTitle,
    formatTime,
    deps,
}: MessageShareSheetProps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigate();
    const cloudName = useCurrentCloudName();
    const { destinations, isLoading } = useShareDestinations(placeId);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [note, setNote] = useState('');

    const text = message ? chatPlainText(message).trim() : '';
    const attachments = useMemo(() => (message ? resendableAttachments(message) : []), [message]);
    const plan = useMemo(() => planMessageShare(attachments), [attachments]);
    const source = useMemo(
        () => (message ? { cid: message.cid, chatId: message.id, text, attachments: plan.accepted } : null),
        [message, text, plan.accepted]
    );

    const onStarted = useCallback(
        (sent: ShareDestination[]) => {
            const first = sent[0];
            const view = t('share.message.view');
            toast({
                title: t('share.message.sent', { count: sent.length }),
                action: (
                    <ToastAction
                        altText={view}
                        onClick={() => navigate(ROUTES.channels.room(first.id), { state: { channel: first.channel } })}
                    >
                        {view}
                    </ToastAction>
                ),
            });
            onOpenChange(false);
        },
        [navigate, onOpenChange, t, toast]
    );

    const { register, share, cancel, phase } = useMessageShare(source, { onStarted, ...(deps ? { deps } : {}) });

    const byId = useMemo(() => new Map(destinations.map(destination => [destination.id, destination])), [destinations]);
    const selected = selectedIds.flatMap(selectedId => byId.get(selectedId) ?? []);
    const busy = phase.kind === 'fetching';
    const hasContent = !!text || plan.accepted.length > 0;
    const canSend = selected.length > 0 && hasContent && !busy && phase.kind !== 'started';

    const sendLabel =
        phase.kind === 'fetching'
            ? t('share.message.fetching', { done: phase.done, total: phase.total })
            : phase.kind === 'fetch-failed'
              ? t('share.message.retry')
              : selected.length > 0
                ? t('share.message.shareTo', { count: selected.length })
                : t('share.message.share');

    const close = (next: boolean) => {
        if (next) return;
        cancel();
        onOpenChange(false);
    };

    const thumbs = plan.accepted.filter(attachment => !!attachment.preview).slice(0, PREVIEW_THUMBS);
    const time = message?.timestamp ? formatTime(message.timestamp) : '';

    return (
        <>
            <ShareSheetFrame
                open={open}
                onOpenChange={close}
                title={t('share.message.title')}
                subtitle={
                    <span className="inline-flex max-w-full items-center rounded-full bg-muted px-2 py-0.5 text-[12px] text-foreground">
                        <span className="truncate">{cloudName}</span>
                    </span>
                }
                trailing={
                    <span className="shrink-0 text-[14px] font-medium tabular-nums text-description">
                        {t('share.count', { count: selected.length, max: SHARE_DESTINATION_MAX })}
                    </span>
                }
                closeLabel={t('share.close')}
                footer={
                    <ShareSheetFooter
                        value={note}
                        onChange={setNote}
                        placeholder={t('share.message.notePlaceholder')}
                        sendLabel={sendLabel}
                        canSend={canSend}
                        isSending={busy}
                        onSend={() => void share({ destinations: selected, note })}
                        attachments={
                            plan.leftOut > 0 ? (
                                <p className="text-[13px] text-description">
                                    {t('share.message.leftOut', { count: plan.leftOut })}
                                </p>
                            ) : undefined
                        }
                    />
                }
            >
                {message && (
                    <figure className="mx-4 mb-2 mt-1 flex flex-col gap-1.5 rounded-2xl bg-secondary px-4 py-3">
                        <figcaption className="flex min-w-0 items-center gap-1.5 text-[13px] text-description">
                            <span className="truncate font-medium text-foreground">
                                {authorName || message.ownerName}
                            </span>
                            <span aria-hidden>·</span>
                            <span className="truncate">{roomTitle}</span>
                            {time && (
                                <>
                                    <span aria-hidden>·</span>
                                    <span className="shrink-0">{time}</span>
                                </>
                            )}
                        </figcaption>
                        {text && (
                            <p className="line-clamp-4 whitespace-pre-wrap break-words text-[15px] text-foreground">
                                {text}
                            </p>
                        )}
                        {plan.accepted.length > 0 && (
                            <div className="flex items-center gap-1.5">
                                {thumbs.map(attachment => (
                                    <img
                                        key={attachment.key}
                                        src={attachment.preview}
                                        alt=""
                                        className="size-12 rounded-lg object-cover"
                                    />
                                ))}
                                <span className="text-[13px] text-description">
                                    {t('share.message.attachments', { count: plan.accepted.length })}
                                </span>
                            </div>
                        )}
                    </figure>
                )}
                <DestinationPicker
                    destinations={destinations}
                    isLoading={isLoading}
                    selected={selectedIds}
                    onChange={setSelectedIds}
                    max={SHARE_DESTINATION_MAX}
                    disabled={busy}
                />
            </ShareSheetFrame>

            {plan.accepted.length > 0 &&
                selected.map(destination => (
                    <DestinationSender
                        key={`${destination.cid}/${destination.id}`}
                        destination={destination}
                        register={register}
                    />
                ))}
        </>
    );
};
