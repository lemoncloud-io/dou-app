import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { runtime, type ChatAttachmentSource, type ShellFileRef } from '@chatic/runtime-react';
import { logger } from '@chatic/logger';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { attachmentPicker } from '../../../bridge/attachmentPicker';
import { haptics } from '../../../bridge/haptics';
import { releaseShareIntake } from '../../../bridge/shareIntake';
import { ROUTES } from '../../../routes/paths';
import { viewRoomAction } from '../components/viewRoomAction';
import type { ShareDestination } from './useShareDestinations';

export type SendFiles = (files: ChatAttachmentSource[], options?: { content?: string }) => Promise<void>;

export interface ShareSendInput {
    destinations: ShareDestination[];
    files: ShellFileRef[];
    content: string;
}

interface ShareSendOptions {
    onSent?: () => void;
}

const liveIntakes = new Map<string, number>();

export const useShareSend = (intakeId: string | null, { onSent }: ShareSendOptions = {}) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigate();
    const sendersRef = useRef(new Map<string, SendFiles>());
    const sentRef = useRef(false);
    const mountedRef = useRef(false);
    const [isSending, setIsSending] = useState(false);

    useEffect(() => {
        mountedRef.current = true;
        if (intakeId) liveIntakes.set(intakeId, (liveIntakes.get(intakeId) ?? 0) + 1);
        return () => {
            mountedRef.current = false;
            if (intakeId) liveIntakes.set(intakeId, (liveIntakes.get(intakeId) ?? 1) - 1);
            setTimeout(() => {
                if (!intakeId || mountedRef.current || sentRef.current) return;
                if ((liveIntakes.get(intakeId) ?? 0) > 0) return;
                liveIntakes.delete(intakeId);
                void releaseShareIntake(intakeId, { discard: true });
            }, 0);
        };
    }, [intakeId]);

    const viewAction = useCallback(
        (destination: ShareDestination) => {
            const view = t('share.view');
            return viewRoomAction(view, () =>
                navigate(ROUTES.channels.room(destination.id), { state: { channel: destination.channel } })
            );
        },
        [navigate, t]
    );

    const register = useCallback((channelId: string, send: SendFiles) => {
        sendersRef.current.set(channelId, send);
        return () => {
            if (sendersRef.current.get(channelId) === send) sendersRef.current.delete(channelId);
        };
    }, []);

    const send = useCallback(
        async ({ destinations, files, content }: ShareSendInput) => {
            if (sentRef.current || destinations.length === 0 || (files.length === 0 && !content)) return;
            sentRef.current = true;
            setIsSending(true);
            haptics.play('success');
            const stay = (notice?: string) => {
                if (notice) toast({ title: notice });
                sentRef.current = false;
                setIsSending(false);
            };

            try {
                if (files.length > 0 && destinations.some(destination => !sendersRef.current.has(destination.id))) {
                    logger.warn('chat.share_send_failed', 'share: a picked room has no sender mounted', {
                        rooms: destinations.length,
                    });
                    stay(t('share.sendFailed'));
                    return;
                }

                let sources: ChatAttachmentSource[] = files;
                let refusedNote: string | undefined;
                if (files.length > 0) {
                    try {
                        const read = await attachmentPicker.readPhotos(files);
                        sources = read.items;
                        if (read.refused.length > 0) {
                            refusedNote = t('share.notSent', { names: read.refused.map(item => item.name).join(', ') });
                        }
                    } catch (error) {
                        logger.warn('file.share_read_failed', 'share: reading the shared photos failed', { error });
                        stay(t('share.sendFailed'));
                        return;
                    }
                    if (sources.length === 0 && !content) {
                        stay(refusedNote);
                        return;
                    }
                }

                const failedRooms: ShareDestination[] = [];
                for (const destination of destinations) {
                    const data = { cid: destination.cid, channelId: destination.id, files: sources.length };
                    const sendFiles = sendersRef.current.get(destination.id);
                    const failed = () => {
                        failedRooms.push(destination);
                        const [first] = failedRooms;
                        toast({
                            title:
                                failedRooms.length === 1
                                    ? t('share.sendFailedIn', { room: first.title })
                                    : t('share.sendFailedSome'),
                            action: viewAction(first),
                        });
                    };
                    if (sources.length === 0) {
                        runtime.data
                            .sendChatInCloud(destination.cid, { channelId: destination.id, content })
                            .catch((error: unknown) => {
                                logger.warn(
                                    'chat.share_send_failed',
                                    `share: text to a ${destination.kind} room failed`,
                                    {
                                        error,
                                        ...data,
                                    }
                                );
                                failed();
                            });
                    } else if (!sendFiles) {
                        logger.warn('chat.share_send_failed', 'share: a room lost its sender during the read', data);
                        failed();
                    } else {
                        sendFiles(sources, content ? { content } : {}).catch((error: unknown) => {
                            logger.warn('chat.share_send_failed', `share: send to a ${destination.kind} room failed`, {
                                error,
                                ...data,
                            });
                            failed();
                        });
                    }
                }

                if (intakeId) void releaseShareIntake(intakeId, { discard: false });
                if (destinations.length === 1) {
                    if (refusedNote) toast({ title: refusedNote });
                    const room = ROUTES.channels.room(destinations[0].id);
                    if (window.location.pathname !== room) {
                        navigate(room, { state: { channel: destinations[0].channel } });
                    }
                } else {
                    toast({
                        title: t('share.sentMany', { count: destinations.length }),
                        description: refusedNote,
                        action: viewAction(destinations[0]),
                    });
                }
                onSent?.();
            } catch (error) {
                logger.warn('chat.share_send_failed', 'share: the send stopped before it started', { error });
                stay(t('share.sendFailed'));
            }
        },
        [intakeId, navigate, onSent, toast, t, viewAction]
    );

    return { register, send, isSending };
};
