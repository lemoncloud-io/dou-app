import { Route, Routes } from 'react-router-dom';

import {
    CloudMoveSignInPage,
    ContactInvitePage,
    InviteWaitingPage,
    PlaceInviteLinkPage,
    PlaceInvitePage,
} from './pages';

export const InviteRoutes = () => {
    return (
        <Routes>
            <Route path="contact" element={<ContactInvitePage />} />
            <Route path="move/:cloudId" element={<CloudMoveSignInPage />} />
            <Route path="place/:placeId" element={<PlaceInvitePage />} />
            <Route path="place/:placeId/link" element={<PlaceInviteLinkPage />} />
            <Route path=":inviteId/waiting" element={<InviteWaitingPage />} />
        </Routes>
    );
};
