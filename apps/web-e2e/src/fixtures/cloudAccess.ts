import type { FakeShell } from '../support/fake-shell/fakeShell';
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
    inviteUsedAt?: number;
    joinedEntries: number;
    linkReplies: Record<string, LinkReply[]>;
    holdLink?: Promise<void>;
    linked: Record<string, string>;
    names: Record<string, string>;
}

type Refusal = { status: number; body: string };

const refuse = (once: Refusal[], always?: Refusal): void => {
    const next = once.shift() ?? always;
    if (next) throw new HttpStatusError(next.status, next.body);
};

export type LinkReply = { status: number; body: string };

export const ANOTHER_ACCOUNT_LINKED: LinkReply = {
    status: 409,
    body: '409 CONFLICT - another account is already linked to this user',
};
export const MEMBER_AS_ANOTHER_USER: LinkReply = {
    status: 409,
    body: '409 CONFLICT - already a member of the cloud as another user',
};
export const LINK_UNAVAILABLE: LinkReply = { status: 503, body: '503 SERVICE UNAVAILABLE - e2e' };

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
        linkReplies: {},
        linked: {},
        names: { [CLOUD.id]: CLOUD.name },
    };
    const codeOf = (url: string) => new URL(url).searchParams.get('code') ?? '';

    backend.useHttp({
        [`GET ${CLOUD.backend}/hello/invite-code`]: request => {
            if (state.refuseRead) throw new HttpStatusError(state.refuseRead.status, state.refuseRead.body);
            return {
                ...cloudInviteView(codeOf(request.url())),
                last4: INVITED_LAST4,
                ...(state.inviteUsedAt && { checkedAt: state.inviteUsedAt }),
            };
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
        'POST /users/0/link-guest': async request => {
            const target = String((request.postDataJSON() as { target?: string }).target);
            state.linkGuests.push(target);
            if (state.holdLink) await state.holdLink;
            const reply = state.linkReplies[target]?.shift();
            if (reply) throw new HttpStatusError(reply.status, reply.body);
            state.linked[target] = state.names[target] ?? target;
            return { id: 'e2e-member', cloudId: target };
        },
        'GET /clouds/0/list': request => {
            state.joinedReads += 1;
            if (state.joined) return { list: [ownedCloudRow()], total: 1 };
            if (new URL(request.url()).searchParams.get('joined') !== '1') return { list: [], total: 0 };
            const list = Object.entries(state.linked).map(([id, name]) => ({ id, name, isOwner: false }));
            return { list, total: list.length };
        },
    });
    return state;
};

export const seedDeviceCloud = (
    shell: FakeShell,
    access: CloudAccessState,
    cloud: { id: string; name: string }
): void => {
    access.names[cloud.id] = cloud.name;
    const joined = shell.cache.entries('invitecloud').find(entry => entry.row.id === CLOUD.id);
    if (!joined) throw new Error('e2e: join a cloud without signing in before seeding another');
    shell.cache.seed('invitecloud', { cid: joined.cid, uid: joined.uid }, [{ ...joined.row, ...cloud, cid: cloud.id }]);
};
