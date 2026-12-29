import type { Page } from '@playwright/test';

import type { FakeBackend } from '../fixtures/backend';
import {
    CLOUD,
    CLOUD_PLACE,
    CLOUD_ROOM,
    CLOUD_USER,
    cloudTokenView,
    installCloud,
    ownedCloudRow,
} from '../fixtures/cloud';
import { GUEST, guestProfile, registerDeviceAnswer } from '../fixtures/guest';
import { home, roomRow } from '../support/app';
import type { FakeShell } from '../support/fake-shell/fakeShell';
import { expect, test } from '../support/test';

const OWNER = { uid: '900777', email: 'owner@user.test', password: 'Orange-1234' } as const;
const CLOUD_OWNER_UID = '1000000';
const DEVICE_SCOPE = { cid: 'global', uid: 'global' };
const DELEGATE = 'POST /users/0/delegate-cloud';

const segment = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = (claims: object): string => [segment({ alg: 'none', typ: 'JWT' }), segment(claims), 'e2e'].join('.');
const claimsOf = (token: string): { uid?: string } =>
    JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());

const ownerSession = (deviceId: string) => {
    const guest = registerDeviceAnswer(deviceId);
    const claims = claimsOf(guest.Token.identityToken);
    return {
        ...guest,
        id: OWNER.uid,
        userRole: 'user',
        name: OWNER.email,
        Token: { ...guest.Token, identityToken: jwt({ ...claims, uid: OWNER.uid, roles: ['user'] }) },
        $auth: { ...guest.$auth, id: 'e2e-auth-owner', userId: OWNER.uid },
    };
};

const cloudTokenOf = (uid: string, userRole: 'user' | 'owner', sid: string) => {
    const view = cloudTokenView(sid);
    const claims = claimsOf(view.Token.identityToken);
    return {
        ...view,
        id: uid,
        userRole,
        Token: { ...view.Token, authId: `${uid}-auth`, identityToken: jwt({ ...claims, uid }) },
    };
};

interface Relay {
    signedIn: boolean;
    delegatedAs: ('guest' | 'owner')[];
}

const installGuestThenOwner = (backend: FakeBackend): Relay => {
    const relay: Relay = { signedIn: false, delegatedAs: [] };
    installCloud(backend, { profileInPlace: true });
    const session = () => (relay.signedIn ? ownerSession(backend.deviceId) : registerDeviceAnswer(backend.deviceId));
    backend.useHttp({
        'POST /oauth/login-user': () => {
            relay.signedIn = true;
            return session();
        },
        'GET /clouds/0/list': () => {
            const list = relay.signedIn ? [ownedCloudRow()] : [];
            return { list, total: list.length };
        },
        [DELEGATE]: () => {
            const as = relay.signedIn ? 'owner' : 'guest';
            relay.delegatedAs.push(as);
            return {
                delegationToken: jwt({
                    typ: 'delegation',
                    uid: as === 'owner' ? OWNER.uid : GUEST.uid,
                    role: as === 'owner' ? 'owner' : 'member',
                }),
                cloudId: CLOUD.id,
                expiredAt: 4_102_444_800_000,
                backend: CLOUD.backend,
                wss: CLOUD.wss,
            };
        },
        [`POST ${CLOUD.backend}/oauth/exchange-token`]: request => {
            const { delegationToken } = request.postDataJSON() as { delegationToken: string };
            return claimsOf(delegationToken).uid === OWNER.uid
                ? cloudTokenOf(CLOUD_OWNER_UID, 'owner', CLOUD.defaultSite)
                : cloudTokenOf(CLOUD_USER.uid, 'user', CLOUD.defaultSite);
        },
    });
    backend.useSocket({
        'auth.refresh': session,
        'auth.switch': session,
        'user.profile': () => {
            const profile = guestProfile(backend.deviceId);
            if (!relay.signedIn) return profile;
            return {
                ...profile,
                uid: OWNER.uid,
                roles: ['user'],
                $user: { ...profile.$user, id: OWNER.uid, userRole: 'user', name: OWNER.email },
            };
        },
    });

    let speaker: string | undefined;
    backend.useSocketAt(CLOUD.wss, {
        'auth.update': data => {
            speaker = claimsOf((data as { token: string }).token).uid;
            return {
                cloudId: CLOUD.id,
                connId: 'e2e-cloud-conn',
                deviceId: backend.deviceId,
                authId: `${speaker}-auth`,
                memberId: speaker,
                state: 'authenticated',
                stateAt: GUEST.createdAt,
                expiresIn: 2_592_000_000,
                error: '',
                member$: { id: speaker, name: speaker },
            };
        },
        'auth.switch': data => {
            const sid = (data as { target: string }).target.split('@')[1];
            return speaker === CLOUD_OWNER_UID
                ? cloudTokenOf(CLOUD_OWNER_UID, 'owner', sid)
                : cloudTokenOf(CLOUD_USER.uid, 'user', sid);
        },
        'user.my-site': () => {
            const list =
                speaker === CLOUD_OWNER_UID
                    ? [{ id: CLOUD_PLACE.id, name: CLOUD_PLACE.name, isOwner: true, createdAt: GUEST.createdAt }]
                    : [];
            return { list, total: list.length };
        },
        'channel.sync': () => {
            const list = speaker === CLOUD_OWNER_UID ? [CLOUD_ROOM] : [];
            return { list, ids: list.map(room => room.id), syncedAt: GUEST.createdAt };
        },
    });
    return relay;
};

const seedGuestCloud = (shell: FakeShell) =>
    shell.cache.seed('invitecloud', DEVICE_SCOPE, [
        {
            id: CLOUD.id,
            cid: CLOUD.id,
            name: CLOUD.name,
            backend: CLOUD.backend,
            wss: CLOUD.wss,
            cloudType: 'invited',
            acceptedBy: [GUEST.uid],
        },
    ]);

const enterAsGuest = async (page: Page, shell: FakeShell, backend: FakeBackend, relay: Relay) => {
    seedGuestCloud(shell);
    await page.goto('/');
    await expect(home(page)).toBeVisible();
    await expect.poll(() => relay.delegatedAs).toEqual(['guest']);
    await expect.poll(() => backend.sentAt(CLOUD.wss, 'auth.update').length).toBeGreaterThan(0);
};

const signInAsOwner = async (page: Page, relay: Relay) => {
    await page.goto('/mypage/login/email');
    await page.getByPlaceholder('Enter your email', { exact: true }).fill(OWNER.email);
    await page.getByPlaceholder('Enter your password', { exact: true }).fill(OWNER.password);
    await page.getByTestId('login-email-submit').click();
    await expect.poll(() => relay.signedIn).toBe(true);
};

const switchToOwnedCloud = async (page: Page) => {
    await page.getByRole('banner').getByRole('button', { name: 'Switch Cloud', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Clouds' });
    await sheet.getByRole('button', { name: new RegExp(`^\\S ${CLOUD.name}\\b`) }).click();
};

const expectOwnersHome = async (page: Page) => {
    await expect(
        page.getByRole('group', { name: 'Places' }).getByRole('button', { name: CLOUD_PLACE.name })
    ).toBeVisible();
    await expect(roomRow(page, CLOUD_ROOM.name)).toBeVisible();
};

test("an owner who signs in where a guest held their cloud's token sees their own places", async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    const relay = installGuestThenOwner(backend);
    await enterAsGuest(page, shell, backend, relay);

    shell.cache.clear();
    await signInAsOwner(page, relay);
    await switchToOwnedCloud(page);

    await expectOwnersHome(page);
    await evidence.shot("The owner's place and room after the guest's token was replaced");
    expect(relay.delegatedAs).toEqual(['guest', 'owner']);
});

test(
    'a slow re-issue and a dropped cloud socket still end on the owner, asked once',
    { tag: '@chaos' },
    async ({ page, shell, backend, chaos, evidence }) => {
        const relay = installGuestThenOwner(backend);
        await enterAsGuest(page, shell, backend, relay);

        shell.cache.clear();
        const lift = chaos.latency(2_500, { http: [DELEGATE] });
        await signInAsOwner(page, relay);
        await switchToOwnedCloud(page);
        await chaos.dropSocket({ endpoint: CLOUD.wss });

        await expectOwnersHome(page);
        chaos.recovered("the owner's place and room are shown");
        lift();
        await evidence.shot("The owner's place after a slow re-issue and a socket drop");
        expect(relay.delegatedAs).toEqual(['guest', 'owner']);
    }
);
