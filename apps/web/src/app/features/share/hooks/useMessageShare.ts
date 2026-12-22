import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { logger } from '@chatic/logger';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { haptics } from '../../../bridge/haptics';
import { fetchForResend } from '../../channels/hooks/useFileDownloads';
import type { ResendAttachment } from '../../channels/utils/messageActions';
import { sendMessageShare } from '../lib/messageShare';
import type { SendFiles } from './useShareSend';
import type { ShareDestination } from './useShareDestinations';

type MessageSharePhase =
    | { kind: 'idle' }
    | { kind: 'fetching'; done: number; total: number }
    | { kind: 'fetch-failed' }
    | { kind: 'started' };

interface MessageShareSource {
    cid: string;
    chatId?: string;
    text: string;
    attachments: readonly ResendAttachment[];
}

interface MessageShareInput {
    destinations: ShareDestination[];
    note: string;
}

export interface MessageShareDeps {
    fetchAttachment: (
        cid: string,
        chatId: string | undefined,
        attachment: ResendAttachment,
        signal: AbortSignal
    ) => Promise<File>;
    sendText: (destination: ShareDestination, content: string) => Promise<unknown>;
}

const defaultDeps: MessageShareDeps = {
    fetchAttachment: (cid, chatId, attachment, signal) => fetchForResend(cid, chatId, attachment, { signal }),
    sendText: (destination, content) =>
        runtime.data.sendChatInCloud(destination.cid, { channelId: destination.id, content }),
};

export const useMessageShare = (
    source: MessageShareSource | null,
    {
        onStarted,
        deps = defaultDeps,
    }: { onStarted: (destinations: ShareDestination[]) => void; deps?: MessageShareDeps }
) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const sendersRef = useRef(new Map<string, SendFiles>());
    const runningRef = useRef(false);
    const abortRef = useRef<AbortController | null>(null);
    const [phase, setPhase] = useState<MessageSharePhase>({ kind: 'idle' });

    // ratchet-allow useEffect -- a room left mid-fetch stops downloading the attachments it will never send
    useEffect(() => () => abortRef.current?.abort(), []);

    const register = useCallback((channelId: string, send: SendFiles) => {
        sendersRef.current.set(channelId, send);
        return () => {
            if (sendersRef.current.get(channelId) === send) sendersRef.current.delete(channelId);
        };
    }, []);

    const share = useCallback(
        async ({ destinations, note }: MessageShareInput): Promise<void> => {
            if (!source || runningRef.current || destinations.length === 0) return;
            const { attachments, text } = source;
            if (attachments.length === 0 && !text) return;
            runningRef.current = true;
            const controller = new AbortController();
            abortRef.current = controller;

            const files: File[] = [];
            if (attachments.length > 0) {
                setPhase({ kind: 'fetching', done: 0, total: attachments.length });
                try {
                    for (const attachment of attachments) {
                        files.push(
                            await deps.fetchAttachment(source.cid, source.chatId, attachment, controller.signal)
                        );
                        setPhase({ kind: 'fetching', done: files.length, total: attachments.length });
                    }
                } catch (error) {
                    runningRef.current = false;
                    if (controller.signal.aborted) return;
                    logger.warn('chat.share_send_failed', 'message share: fetching the attachments failed', {
                        error,
                        count: attachments.length,
                    });
                    setPhase({ kind: 'fetch-failed' });
                    toast({ title: t('share.message.fetchFailed') });
                    return;
                }
                if (destinations.some(destination => !sendersRef.current.has(destination.id))) {
                    runningRef.current = false;
                    setPhase({ kind: 'idle' });
                    logger.warn('chat.share_send_failed', 'message share: a picked room has no sender mounted', {
                        rooms: destinations.length,
                    });
                    toast({ title: t('share.sendFailed') });
                    return;
                }
            }

            haptics.play('success');
            setPhase({ kind: 'started' });
            void sendMessageShare({
                destinations,
                text,
                note,
                files,
                senderOf: channelId => sendersRef.current.get(channelId),
                sendText: deps.sendText,
            }).then(results => {
                const failed = results.filter(result => !result.ok);
                if (failed.length === 0) return;
                for (const result of failed) {
                    logger.warn(
                        'chat.share_send_failed',
                        `message share: send to a ${result.destination.kind} room failed`,
                        {
                            error: result.error,
                            cid: result.destination.cid,
                            channelId: result.destination.id,
                            files: files.length,
                        }
                    );
                }
                toast({ title: t('share.sendFailedSome') });
            });
            onStarted(destinations);
        },
        [deps, onStarted, source, t, toast]
    );

    const cancel = useCallback(() => {
        abortRef.current?.abort();
        abortRef.current = null;
    }, []);

    return { register, share, cancel, phase };
};
