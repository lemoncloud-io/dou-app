import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';

import { ROUTES } from '../../../routes/paths';
import { useShareSheetRequest } from '../../../stores/useShareSheetRequest';

const ShareLinkOpener = () => {
    const { search } = useLocation();
    const open = useShareSheetRequest(state => state.open);
    // ratchet-allow useEffect -- a share URL loaded directly hands its query to the sheet host once, then the route gives way to home
    useEffect(() => open(search), [open, search]);
    return <Navigate to={ROUTES.home} replace />;
};

export const ShareRoutes = () => (
    <Routes>
        <Route index element={<ShareLinkOpener />} />
    </Routes>
);
