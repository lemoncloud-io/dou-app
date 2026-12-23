import { useCallback, useEffect, useMemo } from 'react';
import { Navigate, RouterProvider, createBrowserRouter } from 'react-router-dom';

import { logger } from '@chatic/logger';
import { RouterErrorFallback } from '@chatic/design-system-patterns-mobile/error';
import { runtime } from '@chatic/runtime-react';

import { markBoot } from '../features/debug/metrics/bootMarks';
import { scheduleBootMetricsReport } from '../features/debug/metrics/reportBootMetrics';
import { commonRoutes } from './CommonRoutes';
import { privateRoutes } from './PrivateRoutes';
import { publicRoutes } from './PublicRoutes';
import { ROUTES } from './paths';
import { fillsSwipeSnapshots, installSwipeSnapshotFill, observeRouterRoutes } from '../navigation';
import { screenRenderTrace } from '../runtime/perf';
import { observeScreenViews } from '../runtime/telemetry';
import { bootSplash } from '../runtime/bootSplash';

export const Router = () => {
    const { isAuthenticated, isInitialized } = runtime.session.useSessionAuth();

    useEffect(() => {
        if (!isInitialized) return;
        markBoot('session-initialized');
        scheduleBootMetricsReport();
        bootSplash.markRouteMounted();
    }, [isInitialized]);

    const handleRouterError = useCallback((error: Error): void => {
        logger.error('ROUTER', 'Router Error', { error });
        bootSplash.release('error');
    }, []);

    const router = useMemo(() => {
        const baseRoutes = isAuthenticated
            ? [...privateRoutes, ...commonRoutes, { path: '*', element: <Navigate to={ROUTES.root} replace /> }]
            : [...publicRoutes, ...commonRoutes, { path: '*', element: <Navigate to={ROUTES.auth.login} replace /> }];

        const routesWithErrorElement = baseRoutes.map(route => ({
            ...route,
            errorElement: <RouterErrorFallback onError={handleRouterError} />,
        }));

        return createBrowserRouter(routesWithErrorElement);
    }, [isAuthenticated, handleRouterError]);

    useEffect(() => observeRouterRoutes(router), [router]);
    // ratchet-allow useEffect -- wraps history.pushState and listens to popstate for the app's lifetime, undone on unmount
    useEffect(() => (fillsSwipeSnapshots(runtime.appShell) ? installSwipeSnapshotFill() : undefined), []);
    useEffect(() => observeScreenViews(router), [router]);
    // ratchet-allow useEffect -- subscribes to the router for as long as it lives, undone when it is replaced
    useEffect(() => screenRenderTrace.observe(router), [router]);

    if (!isInitialized) {
        logger.warn('ROUTER', 'Router blocked: isInitialized is false, rendering null');
        return null;
    }

    return <RouterProvider router={router} />;
};
