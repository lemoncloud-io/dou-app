import { HttpStatusError, type FakeBackend } from './backend';
import { CLOUD, cloudInviteView, cloudTokenView, ownedCloudRow } from './cloud';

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
    refuseToken?: { status: number; body: string };
    refuseSend?: { status: number; body: string };
    refuseRead?: { status: number; body: string };
    acceptReplies: { status: number; body: string }[];
    tokenReplies: { status: number; body: string }[];
    holdAccept?: Promise<void>;
    joined: boolean;
    joinedEntries: number;
}

type Refusal = { status: number; body: string };

const refuse = (once: Refusal[], always?: Refusal): void => {
    const next = once.shift() ?? always;
    if (next) throw new HttpStatusError(next.status, next.body);
};

export const installCloudAccess = (backend: FakeBackend): CloudAccessState => {
    const state: CloudAccessState = {
        codesSent: [],
        tokensIssued: [],
        invitesAccepted: [],
        linkGuests: [],
        joinedReads: 0,
        acceptReplies: [],
        tokenReplies: [],
        joined: false,
        joinedEntries: 0,
    };
    const codeOf = (url: string) => new URL(url).searchParams.get('code') ?? '';

    backend.useHttp({
        [`GET ${CLOUD.backend}/hello/invite-code`]: request => {
            if (state.refuseRead) throw new HttpStatusError(state.refuseRead.status, state.refuseRead.body);
            return { ...cloudInviteView(codeOf(request.url())), last4: INVITED_LAST4 };
        },
        'POST /users/0/link-account': request => {
            state.codesSent.push(request.postDataJSON());
            if (state.refuseSend) throw new HttpStatusError(state.refuseSend.status, state.refuseSend.body);
            return { expiredAt: Date.now() + 180_000 };
        },
        'POST /users/0/delegate-cloud': request => {
            const body = request.postDataJSON() as { purpose?: string; target?: string };
            if (body.purpose !== 'invite-accept') {
                if (!state.joined) throw new Error('e2e: only the invite accept token is faked');
                state.joinedEntries += 1;
                return {
                    delegationToken: 'e2e-delegation-token',
                    cloudId: CLOUD.id,
                    expiredAt: 4_102_444_800_000,
                    backend: CLOUD.backend,
                    wss: CLOUD.wss,
                };
            }
            state.tokensIssued.push(body);
            refuse(state.tokenReplies, state.refuseToken);
            return { acceptToken: ACCEPT_TOKEN, expiredAt: Date.now() + 600_000, cloudId: CLOUD.id, linkable: true };
        },
        [`POST ${CLOUD.backend}/oauth/login-invite`]: async request => {
            state.invitesAccepted.push(request.postDataJSON() as Record<string, unknown>);
            if (state.holdAccept) await state.holdAccept;
            refuse(state.acceptReplies, state.refuseAccept);
            return cloudTokenView(CLOUD.defaultSite);
        },
        [`POST ${CLOUD.backend}/oauth/exchange-token`]: () => cloudTokenView(CLOUD.defaultSite),
        'POST /users/0/link-guest': request => {
            state.linkGuests.push(String((request.postDataJSON() as { target?: string }).target));
            return { id: 'e2e-member', cloudId: CLOUD.id };
        },
        'GET /clouds/0/list': () => {
            state.joinedReads += 1;
            return state.joined ? { list: [ownedCloudRow()], total: 1 } : { list: [], total: 0 };
        },
    });
    return state;
};
