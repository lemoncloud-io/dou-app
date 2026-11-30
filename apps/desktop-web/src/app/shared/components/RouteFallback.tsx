import { useTranslation } from 'react-i18next';

import { PageSkeleton, ShellSkeleton } from '@chatic/design-system-patterns-desktop';
import { LoadingFallback } from '@chatic/design-system-components';

interface RouteFallbackProps {
    pathname: string;
    isAuthenticated: boolean;
}

export const RouteFallback = ({ pathname, isAuthenticated }: RouteFallbackProps) => {
    const { t } = useTranslation();
    if (!isAuthenticated) return <LoadingFallback />;
    const label = t('common.loading');
    return pathname === '/' ? <ShellSkeleton label={label} /> : <PageSkeleton label={label} />;
};
