import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import { toast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { permissionCopyKey } from '../lib/permissionCopy';
import { isUsable } from '../lib/permissionDecision';
import { dropPermissionGuide, readPermission } from '../lib/permissionGate';
import { takeResume } from '../lib/permissionMemory';

const ROOM_PATH = /^\/channels\/[^/]+\/room$/;

export const PermissionResumeRunner = () => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { pathname } = useLocation();

    // ratchet-allow useEffect -- takes the kept place once per launch, from the device's store
    useEffect(() => {
        const resume = takeResume();
        if (!resume) return;
        void readPermission(resume.kind).then(status => {
            if (!isUsable(status)) return;
            if (pathname === ROUTES.root && ROOM_PATH.test(resume.path)) navigate(resume.path);
            toast({ title: t(permissionCopyKey(resume.kind, 'granted')) });
        });
    }, []);

    const shownOn = useRef(pathname);
    // ratchet-allow useEffect -- a guide belongs to the screen that opened it, and that screen has just gone
    useEffect(() => {
        if (shownOn.current === pathname) return;
        shownOn.current = pathname;
        dropPermissionGuide();
    }, [pathname]);

    return null;
};
