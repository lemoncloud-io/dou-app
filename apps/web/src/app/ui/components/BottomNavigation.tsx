import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import { useToastLift } from '@chatic/design-system-primitives/components/ui/toaster';
import { FloatingTabBar } from '@chatic/design-system-patterns-mobile';
import {
    IconNavBell,
    IconNavBellSolid,
    IconNavChat,
    IconNavChatSolid,
    IconNavMiniApp,
    IconNavMiniAppSolid,
    IconNavMy,
    IconNavMySolid,
} from '@chatic/design-system-assets/icons';

import { runtime } from '@chatic/runtime-react';
import { useNavigateWithTransition } from '../../navigation/usePageTransition';
import { haptics } from '../../bridge/haptics';
import { ROUTES } from '../../routes/paths';
import { useKeyboardOpen } from '../hooks/useKeyboardOpen';

export const BOTTOM_NAV_TOAST_LIFT = 80;

const isActivePath = (pathname: string, path: string): boolean =>
    path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(path + '/');

export interface BottomNavigationProps {
    unreadTotal?: number;
    hasUnreadNotifications?: boolean;
}

export const BottomNavigation = ({ unreadTotal = 0, hasUnreadNotifications = false }: BottomNavigationProps) => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { pathname } = useLocation();
    const miniAppTab = runtime.settings.useConfigValue<boolean>('feature.miniApp.tab') === true;

    useToastLift(useKeyboardOpen() ? null : BOTTOM_NAV_TOAST_LIFT);

    const items = [
        {
            key: ROUTES.home,
            testId: 'bottom-tab-chat',
            label: t('bottomNav.chat'),
            icon: <IconNavChat />,
            activeIcon: <IconNavChatSolid />,
            badge: unreadTotal,
            badgeLabel: unreadTotal > 0 ? t('bottomNav.unread', { count: unreadTotal }) : undefined,
            active: isActivePath(pathname, ROUTES.home),
        },
        ...(miniAppTab
            ? [
                  {
                      key: ROUTES.miniApps.root,
                      testId: 'bottom-tab-mini-apps',
                      label: t('bottomNav.miniApp'),
                      icon: <IconNavMiniApp />,
                      activeIcon: <IconNavMiniAppSolid />,
                      active: isActivePath(pathname, ROUTES.miniApps.root),
                  },
              ]
            : []),
        {
            key: ROUTES.notifications,
            testId: 'bottom-tab-notifications',
            label: t('bottomNav.notifications'),
            icon: <IconNavBell />,
            activeIcon: <IconNavBellSolid />,
            dot: hasUnreadNotifications,
            dotLabel: hasUnreadNotifications ? t('bottomNav.newNotifications') : undefined,
            active: isActivePath(pathname, ROUTES.notifications),
        },
        {
            key: ROUTES.mypage.root,
            testId: 'bottom-tab-my',
            label: t('bottomNav.my'),
            icon: <IconNavMy />,
            activeIcon: <IconNavMySolid />,
            active: isActivePath(pathname, ROUTES.mypage.root),
        },
    ];

    const select = (key: string) => {
        if (!items.find(item => item.key === key)?.active) haptics.play('selection');
        navigate(key, { replace: true });
    };

    return <FloatingTabBar items={items} onSelect={select} />;
};
