import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { ErrorScreen } from '@chatic/design-system-patterns-desktop';

export const AppErrorScreen = ({ onReload }: { onReload: () => void }) => {
    const { t } = useTranslation();
    return (
        <ErrorScreen
            title={t('error.boundary.title')}
            body={t('error.boundary.body')}
            actionLabel={t('error.boundary.reload')}
            onAction={onReload}
        />
    );
};

interface AppErrorBoundaryProps {
    children: ReactNode;
}

interface AppErrorBoundaryState {
    hasError: boolean;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
    override state: AppErrorBoundaryState = { hasError: false };

    static getDerivedStateFromError(): AppErrorBoundaryState {
        return { hasError: true };
    }

    override componentDidCatch(error: Error, info: ErrorInfo): void {
        logger.error('APP', '[AppErrorBoundary] render failed', { error, componentStack: info.componentStack });
    }

    override render(): ReactNode {
        if (!this.state.hasError) return this.props.children;
        return <AppErrorScreen onReload={() => window.location.reload()} />;
    }
}
