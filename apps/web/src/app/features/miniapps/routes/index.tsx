import { Navigate, Route, Routes } from 'react-router-dom';

import { runtime } from '@chatic/runtime-react';

import { ROUTES } from '../../../routes/paths';
import { MiniAppArrangePage } from '../pages/MiniAppArrangePage';
import { MiniAppDetailPage } from '../pages/MiniAppDetailPage';
import { MiniAppEditPage } from '../pages/MiniAppEditPage';
import { MiniAppFavoritesPage } from '../pages/MiniAppFavoritesPage';
import { MiniAppGridPage } from '../pages/MiniAppGridPage';
import { MiniAppManagePage } from '../pages/MiniAppManagePage';
import { MiniAppRegisterPage } from '../pages/MiniAppRegisterPage';
import { MiniAppSearchPage } from '../pages/MiniAppSearchPage';
import { MiniAppsPage } from '../pages/MiniAppsPage';
import { MyMiniAppsPage } from '../pages/MyMiniAppsPage';

export const MiniAppRoutes = () => {
    const enabled = runtime.settings.useConfigValue<boolean>('feature.miniApp.tab') === true;
    const iconGrid = runtime.settings.useConfigValue<boolean>('feature.miniApp.tabV2') === true;
    if (!enabled) return <Navigate to={ROUTES.home} replace />;
    return (
        <Routes>
            <Route index element={iconGrid ? <MiniAppGridPage /> : <MiniAppsPage />} />
            <Route path="manage" element={iconGrid ? <MyMiniAppsPage /> : <MiniAppManagePage />} />
            {iconGrid && <Route path="register" element={<MiniAppRegisterPage />} />}
            {iconGrid && <Route path="edit/:id" element={<MiniAppEditPage />} />}
            {iconGrid && <Route path="detail/:id" element={<MiniAppDetailPage />} />}
            {iconGrid && <Route path="favorites" element={<MiniAppFavoritesPage />} />}
            {iconGrid && <Route path="arrange" element={<MiniAppArrangePage />} />}
            {iconGrid && <Route path="search" element={<MiniAppSearchPage />} />}
            <Route path="*" element={<Navigate to={ROUTES.miniApps.root} replace />} />
        </Routes>
    );
};
