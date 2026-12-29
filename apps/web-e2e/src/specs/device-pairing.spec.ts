import type { Page } from '@playwright/test';

import type { GoogleOAuthTokenResult } from '@chatic/bridge-messages';

import { CLOUD } from '../fixtures/cloud';
import { cloudApproval, installPairing, PAIRED_ACCOUNT, pairedSession, relayApproval } from '../fixtures/pairing';
import { registerDeviceAnswer } from '../fixtures/guest';
import { myTab } from '../support/app';
import { expect, test } from '../support/test';

const codeOnScreen = (page: Page) => page.getByTestId('pairing-code');

const openCodeScreen = async (page: Page): Promise<void> => {
    await page.goto('/');
    await myTab(page).click();
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('button', { name: 'Sign in with another device' }).click();
};

const openInApp = async (page: Page, path: string): Promise<void> => {
    await page.evaluate(to => {
        window.history.pushState({}, '', to);
        window.dispatchEvent(new PopStateEvent('popstate'));
    }, path);
};

const googleCredential = (platform: GoogleOAuthTokenResult['platform']): GoogleOAuthTokenResult => ({
    platform,
    provider: 'google',
    idToken: 'e2e-google-id-token',
    accessToken: 'e2e-google-access-token',
});

test('a code the app approves shows the done screen with the account, then starts on MY', async ({
    page,
    backend,
    shellPlatform,
    evidence,
}) => {
    const pairing = installPairing(backend, {
        claim: index => (index === 1 ? { status: 'pending' } : relayApproval(backend)),
        claimDelayMs: 1_500,
    });

    await openCodeScreen(page);

    await expect(page.getByRole('heading', { name: 'Sign in with another device' })).toBeVisible();
    await expect(codeOnScreen(page)).toHaveText('0734 4168');
    await expect(page.getByTestId('pairing-qr')).toBeVisible();
    await expect(page.getByTestId('pairing-remaining')).toContainText('New number in');
    await expect(page.getByText('You choose on the other device')).toBeVisible();
    await evidence.shot('the QR, the number and when it renews');
    expect(pairing.requests).toEqual([
        {
            purpose: 'web',
            deviceId: backend.deviceId,
            client:
                shellPlatform === 'ios'
                    ? { name: 'iPhone', platform: 'ios' }
                    : { name: 'Android', platform: 'android' },
        },
    ]);

    await expect(page.getByTestId('pairing-done-title')).toHaveText(`You're in as ${PAIRED_ACCOUNT.approverName}`, {
        timeout: 15_000,
    });
    await expect(page.getByText('Signs out with the device that signed you in')).toBeVisible();
    await page.getByRole('button', { name: 'Why this signs out with that device' }).click();
    await expect(page.getByRole('tooltip')).toContainText('Signing out on the device that signed you in');
    await expect(page.getByText('Link to an account', { exact: true })).toHaveCount(0);
    await evidence.shot('the done screen');

    expect(pairing.claims).toEqual(['e2e-pairing-1', 'e2e-pairing-1']);
    expect(pairing.maxInFlight).toBe(1);

    const logout = backend.sent('auth.logout');
    expect(logout).toHaveLength(1);
    const updates = backend.sent('auth.update');
    const after = updates.filter(frame => backend.frames.indexOf(frame) > backend.frames.indexOf(logout[0]));
    expect(after).toHaveLength(1);
    expect(after[0].connection).toBe(logout[0].connection);
    expect(JSON.stringify(after[0].data)).toContain(pairedSession(backend.deviceId).Token.identityToken);

    await page.getByTestId('pairing-done-start').click();
    await expect(page.getByText('Subscription')).toBeVisible();
    await expect(page.getByText('Link to an account', { exact: true })).toHaveCount(0);
});

test('one linked cloud is never shown by its number, and its name fills in while the done screen is open', async ({
    page,
    backend,
    evidence,
}) => {
    const approval = cloudApproval(backend);
    installPairing(backend, { claim: () => approval });
    let answerName: () => void = () => undefined;
    const nameReleased = new Promise<void>(resolve => (answerName = resolve));
    backend.useSocket({
        'cloud.get': async () => {
            await nameReleased;
            return { id: CLOUD.id, name: CLOUD.name, status: 'active' };
        },
    });

    await openCodeScreen(page);

    const title = page.getByTestId('pairing-done-title');
    const clouds = page.getByTestId('pairing-done-clouds').getByRole('listitem');
    await expect(title).toHaveText('Your cloud is linked', { timeout: 15_000 });
    await expect(clouds).toHaveText(['Linked cloud']);
    await expect(page.getByTestId('pairing-done')).not.toContainText(CLOUD.id);
    await evidence.shot('one linked cloud before its name is known');

    await expect.poll(() => backend.sent('cloud.get').length).toBe(1);
    answerName();
    await expect(title).toHaveText(`The ${CLOUD.name} cloud is linked`);
    await expect(clouds).toContainText([CLOUD.name]);
    await evidence.shot('the same screen once the name arrives');
});

test('several linked clouds are counted, not numbered, and only the entered one gets a name', async ({
    page,
    backend,
    evidence,
}) => {
    const others = ['1000101', '1000102'];
    const approval = cloudApproval(backend, others);
    installPairing(backend, { claim: () => approval });
    let answerName: () => void = () => undefined;
    const nameReleased = new Promise<void>(resolve => (answerName = resolve));
    backend.useSocket({
        'cloud.get': async () => {
            await nameReleased;
            return { id: CLOUD.id, name: CLOUD.name, status: 'active' };
        },
    });

    await openCodeScreen(page);

    const done = page.getByTestId('pairing-done');
    const clouds = page.getByTestId('pairing-done-clouds').getByRole('listitem');
    await expect(page.getByTestId('pairing-done-title')).toHaveText('3 clouds are linked', { timeout: 15_000 });
    await expect(done).toContainText('You entered one of them first.');
    await expect(clouds).toHaveText(['3 clouds']);
    for (const id of [CLOUD.id, ...others]) await expect(done).not.toContainText(id);
    await evidence.shot('several linked clouds before any name is known');

    await expect.poll(() => backend.sent('cloud.get').length).toBe(1);
    answerName();
    await expect(done).toContainText(`You entered ${CLOUD.name} first.`);
    await expect(clouds).toHaveText([new RegExp(CLOUD.name), '2 more clouds']);
    for (const id of others) await expect(done).not.toContainText(id);
    await evidence.shot('several linked clouds once the entered one has a name');
});

test('an expired code is replaced with a new one on its own', async ({ page, backend }) => {
    const pairing = installPairing(backend, {
        claim: (_, pairingId) => (pairingId === 'e2e-pairing-1' ? { status: 'expired' } : { status: 'pending' }),
    });

    await openCodeScreen(page);

    await expect(codeOnScreen(page)).toHaveText('5219 0837');
    await expect(codeOnScreen(page)).not.toHaveCSS('text-decoration-line', 'line-through');
    await expect(page.getByTestId('pairing-remaining')).toBeVisible();
    await expect(page.getByText('This QR has expired.')).toHaveCount(0);
    expect(pairing.requests).toHaveLength(2);
    await expect.poll(() => pairing.claims.at(-1)).toBe('e2e-pairing-2');
});

test('a signed-in app signs a computer in to the account and every cloud it is in, and lists it', async ({
    page,
    shell,
    backend,
    shellPlatform,
    evidence,
}) => {
    const NOW = Date.now();
    const clouds = [
        { id: '1000002', name: 'Lemon', status: 'active' },
        { id: '1000009', name: 'Lime', status: 'active' },
    ];
    const approvals: unknown[] = [];
    shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
    backend.useHttp({
        'POST /users/0/verify-native-token': () => {
            const answer = registerDeviceAnswer(backend.deviceId);
            return {
                ...answer,
                userRole: 'user',
                account$: { id: answer.accountId, stereo: 'google', name: 'owner@example.test' },
            };
        },
        'GET /clouds/0/list': () => ({ sort: '', limit: 2000, page: 0, list: clouds, total: clouds.length }),
        'POST /pairings/0/check': () => ({
            pairingId: 'e2e-check-1',
            purpose: 'web',
            deviceId: 'e2e-computer',
            client: { name: 'Chrome · macOS', platform: 'web' },
            expiredAt: NOW + 180_000,
        }),
        'POST /pairings/e2e-check-1/approve': request => {
            approvals.push(request.postDataJSON());
            return { pairingId: 'e2e-check-1', status: 'approved' };
        },
        'GET /pairings': () => ({
            list: [
                {
                    pairingId: 'e2e-check-1',
                    purpose: 'web',
                    client: { name: 'Chrome · macOS', platform: 'web' },
                    target: { type: 'relay' },
                    targets: [{ type: 'relay' }, ...clouds.map(cloud => ({ type: 'cloud', cloudId: cloud.id }))],
                    status: 'approved',
                    approvedAt: NOW - 3 * 86_400_000,
                    claimedAt: NOW - 3 * 86_400_000,
                },
            ],
        }),
    });
    backend.useSocket({ 'user.list-device': () => ({ list: [], total: 0 }) });

    await page.goto('/');
    await myTab(page).click();
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await expect(page.getByText('Subscription')).toBeVisible();

    await openInApp(page, '/mypage/pairing/approve');
    await page.getByTestId('pairing-approve-input').fill('07344168');

    await expect(page.getByRole('heading', { name: 'Sign in this device?' })).toBeVisible();
    await expect(page.getByTestId('pairing-approve-client')).toHaveText('Web');
    await expect(page.getByTestId('pairing-approve-scope')).toContainText('DoU Home');
    await expect(page.getByTestId('pairing-approve-scope')).toContainText('Clouds: 2');
    await expect(page.getByTestId('pairing-approve-one-cloud')).toBeVisible();
    await evidence.shot('the check before signing a computer in');

    await page.getByTestId('pairing-approve-submit').click();
    await expect.poll(() => approvals).toHaveLength(1);
    const target = (approvals[0] as { target: Array<{ type: string; cloudId?: string }> }).target;
    expect(target[0]).toEqual({ type: 'relay' });
    expect(target.slice(1).map(item => item.cloudId)).toEqual(expect.arrayContaining(['1000002', '1000009']));
    await expect(page.getByText('Subscription')).toBeVisible();

    await openInApp(page, '/mypage/devices');
    const row = page.getByTestId('pairing-row-e2e-check-1');
    await expect(row).toContainText('Web');
    await expect(row).toContainText('Signed in with another device · All clouds · 3 days ago');
    await expect(row.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await evidence.shot('the signed-in devices list');
});
