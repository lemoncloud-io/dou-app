import { useTranslation } from 'react-i18next';

import { runtime, type DomainChannel } from '@chatic/runtime-react';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { toast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { ROUTES } from '../../../routes/paths';
import { requestBackgroundRefresh } from '../../../runtime/backgroundRefresh';

export interface StartDmOptions {
    replace?: boolean;
}

export interface UseStartDmResult {
    startDm: (peerId: string, options?: StartDmOptions) => Promise<DomainChannel | null>;
    isStarting: boolean;
    isAvailable: boolean;
}

export const useStartDm = (): UseStartDmResult => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { startDm, isStarting, isAvailable } = runtime.data.useStartDm({
        requirePlace: true,
        onOpen: ({ room, replace, isMounted }) => {
            if (!room.sid) void requestBackgroundRefresh();
            if (isMounted) navigate(ROUTES.channels.room(room.id), { replace });
        },
        onError: () => toast({ variant: 'destructive', title: t('cloudDm.picker.failed') }),
    });

    return { startDm, isStarting, isAvailable };
};
