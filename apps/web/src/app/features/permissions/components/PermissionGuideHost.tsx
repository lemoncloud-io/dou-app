import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { toast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { useAppForeground } from '../../../bridge/useAppForeground';
import { permissionCopyKey } from '../lib/permissionCopy';
import {
    appReturned,
    closePermissionGuide,
    confirmPermissionGuide,
    permissionGuideClosed,
    setRefusalNotice,
    takeAlternative,
} from '../lib/permissionGate';
import { usePermissionStore } from '../stores/usePermissionStore';
import { PermissionGuideScreen } from './PermissionGuideScreen';

export const PermissionGuideHost = () => {
    const { t } = useTranslation();
    const guide = usePermissionStore(state => state.guide);
    const isOpen = usePermissionStore(state => state.isGuideOpen);

    useAppForeground(() => void appReturned());
    // ratchet-allow useEffect -- registers the toast that answers a refusal, in the current language
    useEffect(() => {
        setRefusalNotice(kind => toast({ title: t(permissionCopyKey(kind, 'offTitle')) }));
        return () => setRefusalNotice(() => undefined);
    }, [t]);

    if (!guide) return null;
    return (
        <PermissionGuideScreen
            key={guide.id}
            guide={guide}
            open={isOpen}
            canOpenSettings={runtime.appShell.systemSettings !== null}
            onConfirm={() => void confirmPermissionGuide()}
            onAlternative={takeAlternative}
            onClose={closePermissionGuide}
            onClosed={permissionGuideClosed}
        />
    );
};
