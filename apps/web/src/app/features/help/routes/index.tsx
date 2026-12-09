import { Navigate, Route, Routes } from 'react-router-dom';

import { ROUTES } from '../../../routes/paths';
import { HelpPage, HelpTopicPage } from '../pages';

export const HelpRoutes = () => (
    <Routes>
        <Route index element={<HelpPage />} />
        <Route path=":topic" element={<HelpTopicPage />} />
        <Route path="*" element={<Navigate to={ROUTES.help.root} replace />} />
    </Routes>
);
