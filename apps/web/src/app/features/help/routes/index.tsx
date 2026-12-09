import { Navigate, Route, Routes, useParams } from 'react-router-dom';

import { ROUTES } from '../../../routes/paths';
import { HelpPage } from '../pages';
import { helpSectionBySlug } from '../topics';

const SectionLink = () => {
    const section = helpSectionBySlug(useParams<{ topic: string }>().topic);
    return <Navigate to={section ? `${ROUTES.help.root}#${section.slug}` : ROUTES.help.root} replace />;
};

export const HelpRoutes = () => (
    <Routes>
        <Route index element={<HelpPage />} />
        <Route path=":topic" element={<SectionLink />} />
        <Route path="*" element={<Navigate to={ROUTES.help.root} replace />} />
    </Routes>
);
