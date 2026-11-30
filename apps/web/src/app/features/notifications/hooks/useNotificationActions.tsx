import { useTranslation } from 'react-i18next';

import { ToastAction } from '@chatic/design-system-primitives/components/ui/toast';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';

import { haptics } from '../../../bridge/haptics';
import { ROUTES } from '../../../routes/paths';
import { useNotificationStore } from '../../../stores/useNotificationStore';
import type { NotificationItem } from '../../../utils/notifications';
import { notificationTarget } from '../utils/rowParts';

export const NOTIFICATION_UNDO_MS = 3000;

export const useNotificationActions = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigateWithTransition();

    const open = (item: NotificationItem) => {
        useNotificationStore.getState().markRead([item.id]);
        navigate(notificationTarget(item, { room: ROUTES.channels.room, thread: ROUTES.channels.thread }));
    };

    const undoAction = (onUndo: () => void) => (
        <ToastAction
            altText={t('notifications.inbox.undo')}
            onClick={() => {
                haptics.play('selection');
                onUndo();
            }}
        >
            {t('notifications.inbox.undo')}
        </ToastAction>
    );

    const markRead = (ids: readonly string[]) => {
        const changed = useNotificationStore.getState().markRead(ids);
        if (changed.length === 0) return;
        haptics.play('success');
        toast({
            title: t('notifications.inbox.markedRead', { count: changed.length }),
            duration: NOTIFICATION_UNDO_MS,
            action: undoAction(() => useNotificationStore.getState().markUnread(changed)),
        });
    };

    const remove = (ids: readonly string[]) => {
        const removed = useNotificationStore.getState().remove(ids);
        if (removed.length === 0) return;
        haptics.play('success');
        toast({
            title: t('notifications.inbox.deleted', { count: removed.length }),
            duration: NOTIFICATION_UNDO_MS,
            action: undoAction(() => useNotificationStore.getState().restore(removed)),
        });
    };

    return { open, markRead, remove };
};
