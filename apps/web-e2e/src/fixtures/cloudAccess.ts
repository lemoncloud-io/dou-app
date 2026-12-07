import { HttpStatusError, type FakeBackend } from './backend';
import { CLOUD, cloudInviteView, cloudTokenView } from './cloud';

export const INVITED_LAST4 = '5678';
export const INVITED_PHONE = '+821012345678';
export const ACCEPT_TOKEN = 'e2e-accept-token';

export interface CloudAccessState {
    codesSent: unknown[];
    tokensIssued: unknown[];
    invitesAccepted: Record<string, unknown>[];
    linkGuests: string[];
    joinedReads: number;
    refuseAccept?: { status: number; body: string };
}

export const installCloudAccess = (backend: FakeBackend): CloudAccessState => {
    const state: CloudAccessState = {
        codesSent: [],
        tokensIssued: [],
        invitesAccepted: [],
        linkGuests: [],
        joinedReads: 0,
    };
    const codeOf = (url: string) => new URL(url).searchParams.get('code') ?? '';

    backend.useHttp({
        [`GET ${CLOUD.backend}/hello/invite-code`]: request => ({
            ...cloudInviteView(codeOf(request.url())),
            last4: INVITED_LAST4,
        }),
        'POST /users/0/link-account': request => {
            state.codesSent.push(request.postDataJSON());
            return { expiredAt: Date.now() + 180_000 };
        },
        'POST /users/0/delegate-cloud': request => {
            const body = request.postDataJSON() as { purpose?: string; target?: string };
            if (body.purpose !== 'invite-accept') throw new Error('e2e: only the invite accept token is faked');
            state.tokensIssued.push(body);
            return { acceptToken: ACCEPT_TOKEN, expiredAt: Date.now() + 600_000, cloudId: CLOUD.id, linkable: true };
        },
        [`POST ${CLOUD.backend}/oauth/login-invite`]: request => {
            state.invitesAccepted.push(request.postDataJSON() as Record<string, unknown>);
            if (state.refuseAccept) throw new HttpStatusError(state.refuseAccept.status, state.refuseAccept.body);
            return cloudTokenView(CLOUD.defaultSite);
        },
        'POST /users/0/link-guest': request => {
            state.linkGuests.push(String((request.postDataJSON() as { target?: string }).target));
            return { id: 'e2e-member', cloudId: CLOUD.id };
        },
        'GET /clouds/0/list': () => {
            state.joinedReads += 1;
            return { list: [], total: 0 };
        },
    });
    return state;
};
