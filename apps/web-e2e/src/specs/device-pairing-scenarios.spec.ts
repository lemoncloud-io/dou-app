import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Page, Request } from '@playwright/test';

import type { GoogleOAuthTokenResult } from '@chatic/bridge-messages';

import { HttpStatusError, type FakeBackend } from '../fixtures/backend';
import { CLOUD_ROOM, cloudInvitePath, installCloud } from '../fixtures/cloud';
import { INVITED_PHONE, installCloudAccess } from '../fixtures/cloudAccess';
import { registerDeviceAnswer } from '../fixtures/guest';
import { installPairing, PAIRED_ACCOUNT, PAIRING_CODES, pairedSession, type ClaimAnswer } from '../fixtures/pairing';
import { PAIRING_QR_GIF } from '../fixtures/pairingQrImages';
import { myTab } from '../support/app';
import { E2E_ENDPOINTS } from '../support/env';
import { expect, test } from '../support/test';

type Lang = 'en' | 'ko';

const LOCALES = join(__dirname, '../../../web/public/locales');
const resources: Record<Lang, Record<string, unknown>> = {
    en: JSON.parse(readFileSync(join(LOCALES, 'en/translation.json'), 'utf8')),
    ko: JSON.parse(readFileSync(join(LOCALES, 'ko/translation.json'), 'utf8')),
};

const translate = (lang: Lang, key: string, values: Record<string, string | number> = {}): string => {
    const found = key
        .split('.')
        .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], resources[lang]);
    if (typeof found !== 'string') throw new Error(`no ${lang} copy for ${key}`);
    return found.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values[name]));
};

const TERMS: Record<Lang, { signInWithAnother: string; cloudToLink: string; linkOneCloud: string; signOut: string }> = {
    en: {
        signInWithAnother: 'Sign in with another device',
        cloudToLink: 'Cloud to link',
        linkOneCloud: 'Pick clouds to link',
        signOut: 'Sign out',
    },
    ko: {
        signInWithAnother: '다른 기기로 로그인',
        cloudToLink: '연동할 클라우드',
        linkOneCloud: '클라우드 골라서 연동하기',
        signOut: '로그아웃',
    },
};

const ENTRY: Record<Lang, string> = { en: 'Sign in on another device', ko: '다른 기기에서 로그인하기' };

const NOW = Date.now();
const DAY = 86_400_000;
const OWNED = [{ id: '1000002', name: 'Lemon', status: 'active' }];
const INVITED = [
    { id: '1000009', name: 'Lime', status: 'active' },
    { id: '1000010', name: 'Pine', status: 'active' },
];
const CHECK_ID = 'e2e-check-1';
const CODE = PAIRING_CODES[0];

const cloudList = (request: Request) => {
    const joined = new URL(request.url()).searchParams.get('joined');
    const list = joined ? [...OWNED, ...INVITED] : OWNED;
    return { sort: '', limit: 2000, page: 0, list, total: list.length, aggr: { status: {} } };
};

const useLanguage = async (page: Page, lang: Lang): Promise<void> => {
    if (lang === 'ko') {
        await page.addInitScript(() => localStorage.setItem('@chatic/config.ui.language', JSON.stringify('ko')));
    }
};

const openInApp = async (page: Page, path: string): Promise<void> => {
    await page.evaluate(to => {
        window.history.pushState({}, '', to);
        window.dispatchEvent(new PopStateEvent('popstate'));
    }, path);
};

const pathOf = (page: Page) => page.evaluate(() => window.location.pathname);

const googleCredential = (platform: GoogleOAuthTokenResult['platform']): GoogleOAuthTokenResult => ({
    platform,
    provider: 'google',
    idToken: 'e2e-google-id-token',
    accessToken: 'e2e-google-access-token',
});

const noLiveCamera = (page: Page) =>
    page.addInitScript(() => {
        Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    });

const refusedLiveCamera = (page: Page) =>
    page.addInitScript(() => {
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: {
                getUserMedia: () => Promise.reject(new DOMException('refused by e2e', 'NotAllowedError')),
                enumerateDevices: () => Promise.resolve([]),
            },
        });
    });

const approvedFor = (backend: FakeBackend, targets: ReadonlyArray<{ type: string; cloudId?: string }>): ClaimAnswer =>
    ({
        status: 'approved',
        target: { type: 'relay' },
        targets,
        approver: { name: PAIRED_ACCOUNT.approverName },
        session: pairedSession(backend.deviceId),
    }) as ClaimAnswer;

const startAsPaired = async (page: Page, lang: Lang): Promise<void> => {
    await page.getByTestId('pairing-done-start').click({ timeout: 15_000 });
    await myTab(page).click();
    await expect(page.getByText(translate(lang, 'mypage.subscription.title')).first()).toBeVisible();
};

const refusePairedUpdates = (backend: FakeBackend, error: string): void => {
    const pairedToken = pairedSession(backend.deviceId).Token.identityToken;
    const answer = backend.handlerOf('auth.update');
    backend.useSocket({
        'auth.update': (data, frame) =>
            (data as { token?: string }).token === pairedToken
                ? { state: 'failed', error, deviceId: backend.deviceId }
                : answer(data, frame),
    });
};

const expectSignedOut = async (page: Page, lang: Lang): Promise<void> => {
    await expect(page.getByTestId('mypage-paired')).toHaveCount(0, { timeout: 15_000 });
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe('/');
    await myTab(page).click();
    await expect(
        page.getByText(translate(lang, 'mypage.accountScreens.profile.signedOut'), { exact: true })
    ).toBeVisible();
};

const ACCOUNT_TARGETS = [
    { type: 'relay' },
    ...[...OWNED, ...INVITED].map(cloud => ({ type: 'cloud', cloudId: cloud.id })),
];

interface PhoneRelay {
    checks: unknown[];
    approvals: unknown[];
    denials: number;
    revokes: string[];
    unlinks: unknown[];
}

const phoneRelay = (
    backend: FakeBackend,
    options: {
        check?: (index: number) => unknown;
        approve?: (index: number, body: unknown) => unknown;
        client?: { name: string; platform: string };
    } = {}
): PhoneRelay => {
    const relay: PhoneRelay = { checks: [], approvals: [], denials: 0, revokes: [], unlinks: [] };
    const view = {
        pairingId: CHECK_ID,
        purpose: 'web',
        deviceId: 'e2e-computer',
        client: options.client ?? { name: 'Chrome · macOS', platform: 'web' },
        expiredAt: NOW + 180_000,
    };
    backend.useHttp({
        'POST /users/0/verify-native-token': () => {
            const answer = registerDeviceAnswer(backend.deviceId);
            return {
                ...answer,
                userRole: 'user',
                account$: { id: answer.accountId, stereo: 'google', name: 'owner@example.test' },
            };
        },
        'GET /clouds/0/list': cloudList,
        'POST /pairings/0/check': request => {
            relay.checks.push(request.postDataJSON());
            return options.check ? options.check(relay.checks.length) : view;
        },
        [`POST /pairings/${CHECK_ID}/approve`]: request => {
            const body = request.postDataJSON();
            relay.approvals.push(body);
            return options.approve?.(relay.approvals.length, body) ?? { pairingId: CHECK_ID, status: 'approved' };
        },
        [`POST /pairings/${CHECK_ID}/deny`]: () => {
            relay.denials += 1;
            return { pairingId: CHECK_ID, status: 'denied' };
        },
    });
    return relay;
};

const signInPhone = async (page: Page, lang: Lang): Promise<void> => {
    await page.goto('/');
    await myTab(page).click();
    await page
        .getByRole('button', { name: translate(lang, 'mypage.accountScreens.profile.signIn'), exact: true })
        .click();
    await page.getByRole('button', { name: translate(lang, 'mypageLogin.continueWithGoogle') }).click();
    await expect(page.getByText(translate(lang, 'mypage.subscription.title')).first()).toBeVisible();
};

const openApproveFromMy = async (page: Page, lang: Lang): Promise<void> => {
    await page.getByRole('button', { name: ENTRY[lang] }).click();
    await expect(page.getByTestId('pairing-approve-input')).toBeVisible();
};

const openCodeScreen = async (page: Page, lang: Lang): Promise<void> => {
    await page.goto('/');
    await myTab(page).click();
    await page
        .getByRole('button', { name: translate(lang, 'mypage.accountScreens.profile.signIn'), exact: true })
        .click();
    await page.getByRole('button', { name: TERMS[lang].signInWithAnother }).click();
};

const outcome = (page: Page) => page.getByTestId('pairing-outcome');

for (const lang of ['en', 'ko'] as const) {
    const t = (key: string, values?: Record<string, string | number>) => translate(lang, key, values);
    const terms = TERMS[lang];

    test.describe(`${lang} · computer`, () => {
        test.use({ inApp: false, viewport: { width: 1280, height: 820 } });
        test.beforeEach(async ({ page }) => useLanguage(page, lang));

        test(`7 → 15: the QR and number, then the done screen with the whole account (${lang})`, async ({
            page,
            backend,
            evidence,
        }) => {
            const pairing = installPairing(backend, {
                claim: index => (index === 1 ? { status: 'pending' } : approvedFor(backend, ACCOUNT_TARGETS)),
                claimDelayMs: 1_000,
            });
            backend.useHttp({ 'GET /clouds/0/list': cloudList });

            await openCodeScreen(page, lang);
            await expect(page.getByRole('heading', { name: terms.signInWithAnother })).toBeVisible();
            await expect(page.getByText(t('pairing.code.instruction'))).toBeVisible();
            await expect(page.getByTestId('pairing-qr')).toBeVisible();
            await expect(page.getByTestId('pairing-code')).toHaveText('0734 4168');
            await expect(page.getByText(t('pairing.code.decideBody'))).toBeVisible();
            await evidence.shot(`${lang} 7 the QR and the number`);
            expect(pairing.requests).toEqual([expect.objectContaining({ purpose: 'web', deviceId: backend.deviceId })]);

            await expect(page.getByTestId('pairing-done-title')).toHaveText(
                t('pairing.done.title', { name: PAIRED_ACCOUNT.approverName }),
                { timeout: 15_000 }
            );
            await expect(page.getByText(t('pairing.done.linkedLabel'))).toBeVisible();
            await page.getByRole('button', { name: t('pairing.done.linkedWhy') }).click();
            await expect(page.getByRole('tooltip')).toHaveText(t('pairing.done.linkedTip'));
            await evidence.shot(`${lang} 15 the done screen`);

            expect(pairing.claims).toEqual(['e2e-pairing-1', 'e2e-pairing-1']);
            expect(pairing.maxInFlight).toBe(1);
            expect(backend.sent('auth.logout')).toHaveLength(1);
            const updates = backend.sent('auth.update').map(frame => JSON.stringify(frame.data));
            expect(
                updates.filter(data => data.includes(pairedSession(backend.deviceId).Token.identityToken))
            ).toHaveLength(1);

            await page.getByTestId('pairing-done-start').click();
            await myTab(page).click();
            await expect(page.getByText(t('mypage.subscription.title')).first()).toBeVisible();
            await expect(page.getByText(t('mypage.accountScreens.profile.signedOut'), { exact: true })).toHaveCount(0);
        });

        test(`Q1 an expired QR is swapped by itself, and after five a "get a new QR" button (${lang})`, async ({
            page,
            backend,
            evidence,
        }) => {
            const pairing = installPairing(backend, { claim: () => ({ status: 'expired' }) });

            await openCodeScreen(page, lang);
            await expect(outcome(page)).toContainText(t('pairing.code.expired'), { timeout: 20_000 });
            expect(pairing.requests).toHaveLength(6);
            await expect(page.getByTestId('pairing-code')).toHaveText('2059 7346');
            await expect(page.getByTestId('pairing-code')).toHaveCSS('text-decoration-line', 'line-through');
            await evidence.shot(`${lang} Q1 renewals used up`);

            await outcome(page)
                .getByRole('button', { name: t('pairing.code.newCode') })
                .click();
            await expect.poll(() => pairing.requests.length).toBe(7);
            await expect(page.getByTestId('pairing-code')).toHaveText('7531 8460');
        });

        test(`Q5 the phone declined: the computer says so and offers a new QR (${lang})`, async ({
            page,
            backend,
            evidence,
        }) => {
            const pairing = installPairing(backend, {
                claim: (_, pairingId) => (pairingId === 'e2e-pairing-1' ? { status: 'denied' } : { status: 'pending' }),
            });

            await openCodeScreen(page, lang);
            await expect(outcome(page)).toContainText(t('pairing.code.denied'));
            await expect(page.getByTestId('pairing-code')).toHaveCount(0);
            await evidence.shot(`${lang} Q5 declined on the phone`);
            await outcome(page)
                .getByRole('button', { name: t('pairing.code.newCode') })
                .click();
            await expect(page.getByTestId('pairing-code')).toHaveText('5219 0837');
            expect(pairing.requests).toHaveLength(2);
            expect(backend.sent('auth.logout')).toHaveLength(0);
        });

        test(`Q3 a QR another phone already used ends the wait and starts over (${lang})`, async ({
            page,
            backend,
        }) => {
            const pairing = installPairing(backend, {
                claim: (_, pairingId) =>
                    pairingId === 'e2e-pairing-1' ? { status: 'claimed' } : { status: 'pending' },
            });

            await openCodeScreen(page, lang);
            await expect(outcome(page)).toContainText(t('pairing.code.lost'));
            await outcome(page)
                .getByRole('button', { name: t('pairing.code.startOver') })
                .click();
            await expect(page.getByTestId('pairing-code')).toHaveText('5219 0837');
            expect(pairing.requests).toHaveLength(2);
            expect(backend.sent('auth.logout')).toHaveLength(0);
        });

        test(
            `chaos: claim 503s, the link drops and comes back, then one sign-in (${lang})`,
            { tag: '@chaos' },
            async ({ page, backend, chaos }) => {
                let approve = false;
                const pairing = installPairing(backend, {
                    claim: () => (approve ? approvedFor(backend, ACCOUNT_TARGETS) : { status: 'pending' }),
                });

                await openCodeScreen(page, lang);
                await expect(page.getByTestId('pairing-code')).toHaveText('0734 4168');
                chaos.failHttp('POST /pairings/e2e-pairing-1/claim', { status: 503, times: 2 });
                await expect.poll(() => chaos.unfired().length, { timeout: 10_000 }).toBe(0);
                await chaos.offline();
                await page.waitForTimeout(2_500);
                await chaos.online();
                await expect(page.getByTestId('pairing-code')).toHaveText('0734 4168');
                approve = true;

                await expect(page.getByTestId('pairing-done-title')).toBeVisible({ timeout: 20_000 });
                chaos.recovered('the computer signed in after 503s and an offline spell');
                expect(pairing.requests).toHaveLength(1);
                await expect.poll(() => backend.sent('auth.logout').length).toBe(1);
                await expect(page.getByTestId('pairing-outcome')).toHaveCount(0);
            }
        );

        test(
            `chaos: the socket drops while the computer applies the session (${lang})`,
            { tag: '@chaos' },
            async ({ page, backend, chaos }) => {
                let approve = false;
                installPairing(backend, {
                    claim: () => (approve ? approvedFor(backend, ACCOUNT_TARGETS) : { status: 'pending' }),
                });

                await openCodeScreen(page, lang);
                await expect(page.getByTestId('pairing-code')).toBeVisible();
                const lift = chaos.latency(2_000, { socket: ['auth.update'] });
                approve = true;
                await expect(page.getByText(t('pairing.code.applying'))).toBeVisible({ timeout: 10_000 });
                await chaos.dropSocket({ downFor: 2_000 });
                lift();

                await expect(page.getByTestId('pairing-done-title')).toBeVisible({ timeout: 25_000 });
                chaos.recovered('the done screen after a socket drop mid-apply');
                await expect.poll(() => backend.sent('auth.logout').length).toBe(1);
                await page.getByTestId('pairing-done-start').click();
                await myTab(page).click();
                await expect(page.getByText(t('mypage.subscription.title')).first()).toBeVisible();
            }
        );

        test(`Q7 a revoked sign-in ends on the first answer of the next connection (${lang})`, async ({
            page,
            backend,
            evidence,
        }) => {
            installPairing(backend, { claim: () => approvedFor(backend, ACCOUNT_TARGETS) });
            await openCodeScreen(page, lang);
            await startAsPaired(page, lang);

            refusePairedUpdates(backend, '403 NOT ALLOWED - session revoked @doPostVerifyTokenV2(hello/)');
            await backend.dropSockets();

            await expectSignedOut(page, lang);
            await evidence.shot(`${lang} Q7 the computer is signed out after the revoke`);
        });

        test(
            `chaos: a revoke read from the renewal after a 503 ends the sign-in (${lang})`,
            { tag: '@chaos' },
            async ({ page, backend, chaos }) => {
                installPairing(backend, { claim: () => approvedFor(backend, ACCOUNT_TARGETS) });
                await openCodeScreen(page, lang);
                await startAsPaired(page, lang);

                chaos.failSocket('auth.update', {
                    endpoint: E2E_ENDPOINTS.socket,
                    error: '503 SERVICE UNAVAILABLE - busy',
                    times: 1,
                });
                chaos.failSocket('auth.refresh', {
                    endpoint: E2E_ENDPOINTS.socket,
                    error: '403 NOT ALLOWED - pairing revoked @refreshAccessToken(e2e-auth)',
                    times: 1,
                });
                await chaos.dropSocket();

                await expectSignedOut(page, lang);
                chaos.recovered('the revoked computer is a guest again');
            }
        );

        test(
            `chaos: refusals that name no revoke keep the computer signed in (${lang})`,
            { tag: '@chaos' },
            async ({ page, backend, chaos }) => {
                installPairing(backend, { claim: () => approvedFor(backend, ACCOUNT_TARGETS) });
                backend.useSocket({ 'auth.refresh': () => pairedSession(backend.deviceId) });
                await openCodeScreen(page, lang);
                await startAsPaired(page, lang);

                chaos.failSocket('auth.update', {
                    endpoint: E2E_ENDPOINTS.socket,
                    error: '403 NOT ALLOWED - invalid sign @auth.update(e2e)',
                    times: 1,
                });
                chaos.failSocket('auth.refresh', {
                    endpoint: E2E_ENDPOINTS.socket,
                    error: '503 SERVICE UNAVAILABLE - busy',
                    times: 1,
                });
                const renewals = backend.sent('auth.refresh').length;
                await chaos.dropSocket({ downFor: 2_000 });

                await expect
                    .poll(() => backend.sent('auth.refresh').length, { timeout: 20_000 })
                    .toBeGreaterThan(renewals + 1);
                chaos.recovered('the sign-in was renewed after the refusals');
                await page.waitForTimeout(1_000);
                await expect(page.getByText(t('mypage.subscription.title')).first()).toBeVisible();
                await expect(page.getByText(t('mypage.accountScreens.profile.signedOut'), { exact: true })).toHaveCount(
                    0
                );
            }
        );
    });

    test.describe(`${lang} · computer in a cloud`, () => {
        test.beforeEach(async ({ page }) => useLanguage(page, lang));

        test(`Q6 inside a cloud: one "leave the cloud and continue" button, then the QR (${lang})`, async ({
            page,
            shell,
            backend,
            evidence,
        }) => {
            installCloud(backend, { profileInPlace: true });
            installCloudAccess(backend);
            const pairing = installPairing(backend, { claim: () => ({ status: 'pending' }) });

            shell.push('OnNavigate', { path: cloudInvitePath('E2EFIRST'), replace: false });
            await page.goto('/');
            await page.getByRole('button', { name: t('inviteAccept.acceptWithoutSignIn'), exact: true }).click();
            await page.getByPlaceholder(t('phoneVerify.phonePlaceholder')).fill(INVITED_PHONE);
            await page.getByRole('button', { name: t('phoneVerify.sendCode') }).click();
            await page.getByPlaceholder(t('phoneVerify.codePlaceholder')).fill('123456');
            await page
                .getByRole('dialog')
                .getByRole('button', { name: t('inviteAcceptVerify.confirm'), exact: true })
                .click();
            await expect.poll(() => pathOf(page)).toBe(`/channels/${CLOUD_ROOM.id}/room`);

            await openInApp(page, '/mypage');
            await page.getByRole('button', { name: t('mypage.accountScreens.profile.signIn'), exact: true }).click();
            await page.getByRole('button', { name: terms.signInWithAnother }).click();
            const blocked = page.getByTestId('pairing-in-cloud');
            await expect(blocked.getByRole('heading', { name: terms.signInWithAnother })).toBeVisible();
            await expect(blocked).toContainText(t('pairing.code.inCloud'));
            await expect(blocked.getByRole('button')).toHaveText(t('pairing.code.inCloudSignOut'));
            expect(pairing.requests).toHaveLength(0);
            await evidence.shot(`${lang} Q6 inside a cloud`);

            await page.getByTestId('pairing-in-cloud-signout').click();
            await expect(page.getByTestId('pairing-code')).toHaveText('0734 4168', { timeout: 15_000 });
            expect(pairing.requests).toHaveLength(1);
        });
    });

    test.describe(`${lang} · phone`, () => {
        test.beforeEach(async ({ page }) => useLanguage(page, lang));

        test(`14 by code: the whole account, invited clouds included (D8) (${lang})`, async ({
            page,
            shell,
            backend,
            shellPlatform,
            evidence,
        }) => {
            shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
            const relay = phoneRelay(backend);

            await signInPhone(page, lang);
            await openApproveFromMy(page, lang);
            await expect(page.getByRole('heading', { name: t('pairing.approve.title') })).toBeVisible();
            await expect(page.getByText(t('pairing.approve.instruction'))).toBeVisible();
            await page.getByTestId('pairing-approve-input').fill(CODE);

            await expect(page.getByRole('heading', { name: t('pairing.approve.question') })).toBeVisible();
            await expect(page.getByTestId('pairing-approve-client')).toHaveText(t('pairing.devices.kind.web'));
            await expect(page.getByText(t('pairing.approve.justShown'))).toBeVisible();
            const scope = page.getByTestId('pairing-approve-scope');
            await expect(scope).toContainText(t('pairing.approve.home'));
            await expect(scope).toContainText(
                t('pairing.approve.clouds', {
                    count: 3,
                    parts: `${t('pairing.approve.cloudsOwned', { count: 1 })} · ${t('pairing.approve.cloudsJoined', { count: 2 })}`,
                })
            );
            await expect(page.getByTestId('pairing-approve-one-cloud')).toHaveText(terms.linkOneCloud);
            await evidence.shot(`${lang} 14 the check before signing a computer in`);
            expect(relay.checks).toEqual([{ code: CODE }]);

            await page.getByTestId('pairing-approve-submit').click();
            await expect(page.getByText(t('pairing.approve.approved'), { exact: true })).toBeVisible();
            expect(relay.approvals).toEqual([{ target: ACCOUNT_TARGETS }]);
            await expect.poll(() => pathOf(page)).not.toContain('/pairing/approve');
            expect(relay.approvals).toHaveLength(1);
        });

        test(`14 by QR: the camera's QR fills the code (${lang})`, async ({ page, shell, backend, shellPlatform }) => {
            await noLiveCamera(page);
            shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
            shell.handle(
                'OpenCamera',
                () => ({ assets: [{ base64: PAIRING_QR_GIF.code07344168, type: 'image/gif' }] }) as never
            );
            const relay = phoneRelay(backend);

            await signInPhone(page, lang);
            await openApproveFromMy(page, lang);
            await page.getByTestId('pairing-approve-scan').click();
            await expect(page.getByRole('heading', { name: t('pairing.approve.question') })).toBeVisible();
            expect(relay.checks).toEqual([{ code: CODE }]);
            expect(shell.received('OpenCamera')).toHaveLength(1);
        });

        test(`14 pick clouds: the sheet and a several-cloud approval (${lang})`, async ({
            page,
            shell,
            backend,
            shellPlatform,
            evidence,
        }) => {
            shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
            const relay = phoneRelay(backend);

            await signInPhone(page, lang);
            await openApproveFromMy(page, lang);
            await page.getByTestId('pairing-approve-input').fill(CODE);
            await page.getByTestId('pairing-approve-one-cloud').click();
            const sheet = page.getByRole('dialog');
            await expect(sheet.getByRole('heading', { name: terms.cloudToLink })).toBeVisible();
            await expect(page.getByTestId('pairing-approve-cloud-list').getByRole('listitem')).toHaveCount(3);
            await expect(page.getByTestId('pairing-target-1000009')).toContainText(t('pairing.done.joined'));
            await expect(page.getByTestId('pairing-target-1000002')).toContainText(t('pairing.done.owned'));
            await expect(page.getByTestId('pairing-approve-pick-submit')).toBeDisabled();
            await expect(page.getByTestId('pairing-approve-pick-count')).toHaveText(
                t('pairing.approve.pickCount', { count: 0, max: 20 })
            );

            await page.getByTestId('pairing-target-1000009').click();
            await expect(page.getByTestId('pairing-target-1000009')).toHaveAttribute('aria-checked', 'true');
            await expect(page.getByTestId('pairing-approve-pick-submit')).toHaveText(
                t('pairing.approve.pickSubmitOne', { cloud: 'Lime' })
            );
            await page.getByTestId('pairing-target-1000010').click();
            await expect(page.getByTestId('pairing-approve-pick-submit')).toHaveText(
                t('pairing.approve.pickSubmitMany', { count: 2 })
            );
            await evidence.shot(`${lang} 14 the clouds to link`);
            await page.getByTestId('pairing-approve-pick-submit').click();
            await expect(page.getByText(t('pairing.approve.approved'), { exact: true })).toBeVisible();
            expect(relay.approvals).toEqual([
                {
                    target: [
                        { type: 'cloud', cloudId: '1000009' },
                        { type: 'cloud', cloudId: '1000010' },
                    ],
                },
            ]);
        });

        test(`14 pick clouds: a refused cloud is left out and the rest go on a second tap (${lang})`, async ({
            page,
            shell,
            backend,
            shellPlatform,
            evidence,
        }) => {
            shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
            const relay = phoneRelay(backend, {
                approve: index => {
                    if (index === 1) throw new HttpStatusError(403, '403 FORBIDDEN - cloud[1000010] is not available');
                    return undefined;
                },
            });

            await signInPhone(page, lang);
            await openApproveFromMy(page, lang);
            await page.getByTestId('pairing-approve-input').fill(CODE);
            await page.getByTestId('pairing-approve-one-cloud').click();
            await page.getByTestId('pairing-approve-pick-all').click();
            await page.getByTestId('pairing-approve-pick-submit').click();

            await expect(page.getByTestId('pairing-approve-pick-refused')).toHaveText(
                t('pairing.approve.pickRefusedNote')
            );
            await expect(page.getByTestId('pairing-target-1000010')).toHaveAttribute('aria-checked', 'false');
            await expect(page.getByTestId('pairing-target-1000010')).toBeDisabled();
            await expect(page.getByTestId('pairing-target-1000010')).toContainText(t('pairing.approve.pickRefused'));
            await expect(page.getByTestId('pairing-approve-pick-submit')).toHaveText(
                t('pairing.approve.pickSubmitMany', { count: 2 })
            );
            await evidence.shot(`${lang} 14 a refused cloud is left out`);
            expect(relay.checks).toEqual([{ code: CODE }]);

            await page.getByTestId('pairing-approve-pick-submit').click();
            await expect(page.getByText(t('pairing.approve.approved'), { exact: true })).toBeVisible();
            expect(relay.approvals).toEqual([
                {
                    target: [
                        { type: 'cloud', cloudId: '1000002' },
                        { type: 'cloud', cloudId: '1000009' },
                        { type: 'cloud', cloudId: '1000010' },
                    ],
                },
                {
                    target: [
                        { type: 'cloud', cloudId: '1000002' },
                        { type: 'cloud', cloudId: '1000009' },
                    ],
                },
            ]);
            expect(relay.checks).toHaveLength(1);
        });

        test(`14 a cloud the relay refuses without naming it says it can't be linked (${lang})`, async ({
            page,
            shell,
            backend,
            shellPlatform,
        }) => {
            shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
            const relay = phoneRelay(backend, {
                approve: () => {
                    throw new HttpStatusError(403, '403 FORBIDDEN - not a member');
                },
            });

            await signInPhone(page, lang);
            await openApproveFromMy(page, lang);
            await page.getByTestId('pairing-approve-input').fill(CODE);
            await page.getByTestId('pairing-approve-one-cloud').click();
            await page.getByTestId('pairing-target-1000009').click();
            await page.getByTestId('pairing-approve-pick-submit').click();
            await expect(page.getByTestId('pairing-approve-error')).toHaveText(
                t('pairing.approve.errors.targetRefused')
            );
            await expect(page.getByTestId('pairing-approve-pick-submit')).toBeEnabled();
            expect(relay.approvals).toEqual([{ target: { type: 'cloud', cloudId: '1000009' } }]);
        });

        test(`Q1 an expired code on the phone asks for the other device's screen again (${lang})`, async ({
            page,
            shell,
            backend,
            shellPlatform,
        }) => {
            shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
            phoneRelay(backend, {
                check: () => {
                    throw new HttpStatusError(400, '400 BAD REQUEST - pairing expired');
                },
            });

            await signInPhone(page, lang);
            await openApproveFromMy(page, lang);
            await page.getByTestId('pairing-approve-input').fill(CODE);
            await expect(page.getByTestId('pairing-approve-error')).toHaveText(t('pairing.approve.errors.expired'));
            await expect(page.getByTestId('pairing-approve-input')).toBeEnabled();
        });

        test(`Q3 a QR already used, and a number that isn't there (${lang})`, async ({
            page,
            shell,
            backend,
            shellPlatform,
        }) => {
            shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
            const relay = phoneRelay(backend, {
                check: index => {
                    if (index === 1) throw new HttpStatusError(404, '404 NOT FOUND - pairing');
                    return {
                        pairingId: CHECK_ID,
                        purpose: 'web',
                        deviceId: 'e2e-computer',
                        client: { name: 'Chrome · macOS', platform: 'web' },
                        expiredAt: NOW + 180_000,
                    };
                },
                approve: () => {
                    throw new HttpStatusError(409, '409 CONFLICT - already handled');
                },
            });

            await signInPhone(page, lang);
            await openApproveFromMy(page, lang);
            await page.getByTestId('pairing-approve-input').fill(PAIRING_CODES[1]);
            await expect(page.getByTestId('pairing-approve-error')).toHaveText(t('pairing.approve.errors.notFound'));
            await page.getByTestId('pairing-approve-input').fill(CODE);
            await page.getByTestId('pairing-approve-submit').click();
            await expect(page.getByTestId('pairing-approve-error')).toHaveText(
                t('pairing.approve.errors.alreadyHandled')
            );
            expect(relay.approvals).toHaveLength(1);
        });

        test(`Q4 an old app, a QR that isn't ours, and a photo with no QR (${lang})`, async ({
            page,
            shell,
            backend,
            shellPlatform,
        }) => {
            await noLiveCamera(page);
            shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
            const photos = [
                { assets: [{ type: 'image/jpeg' }] },
                { assets: [{ base64: PAIRING_QR_GIF.notDou, type: 'image/gif' }] },
                { assets: [{ base64: PAIRING_QR_GIF.blank, type: 'image/gif' }] },
            ];
            let shot = 0;
            shell.handle('OpenCamera', () => photos[shot++] as never);
            const relay = phoneRelay(backend);

            await signInPhone(page, lang);
            await openApproveFromMy(page, lang);
            const scan = page.getByTestId('pairing-approve-scan');
            await scan.click();
            await expect(page.getByText(t('pairing.approve.scanOldApp'))).toBeVisible();
            await scan.click();
            await expect(page.getByText(t('pairing.approve.scanNotOurs'))).toBeVisible();
            await scan.click();
            await expect(page.getByText(t('pairing.approve.scanNoQr'))).toBeVisible();
            await expect(page.getByTestId('pairing-approve-input')).toBeEditable();
            expect(relay.checks).toHaveLength(0);
        });

        test(`Q4 no camera permission: a guide that opens Settings (${lang})`, async ({
            page,
            shell,
            backend,
            shellPlatform,
        }) => {
            await refusedLiveCamera(page);
            shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
            phoneRelay(backend);

            await signInPhone(page, lang);
            await openApproveFromMy(page, lang);
            await page.getByTestId('pairing-approve-scan').click();
            const dialog = page.getByRole('dialog', { name: t('permissions.camera.headline') });
            await expect(dialog).toBeVisible();
            await dialog.getByRole('button', { name: t('permissions.actions.openSettings') }).click();
            await expect.poll(() => shell.received('OpenSettings').length).toBe(1);
        });

        test(`Q5 declining on the phone sends one deny and leaves (${lang})`, async ({
            page,
            shell,
            backend,
            shellPlatform,
        }) => {
            shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
            const relay = phoneRelay(backend);

            await signInPhone(page, lang);
            await openApproveFromMy(page, lang);
            await page.getByTestId('pairing-approve-input').fill(CODE);
            await page.getByTestId('pairing-approve-deny').click();
            await expect(page.getByText(t('pairing.approve.denied'), { exact: true })).toBeVisible();
            expect(relay.denials).toBe(1);
            expect(relay.approvals).toHaveLength(0);
            await expect.poll(() => pathOf(page)).not.toContain('/pairing/approve');
        });

        test(`Q2 a phone that isn't signed in has no way in to approve (${lang})`, async ({ page }) => {
            await page.goto('/');
            await myTab(page).click();
            await expect(page.getByText(t('mypage.accountScreens.profile.signedOut'), { exact: true })).toBeVisible();
            await expect(page.getByRole('button', { name: ENTRY[lang] })).toHaveCount(0);
            await openInApp(page, '/mypage/pairing/approve');
            await expect.poll(() => pathOf(page)).toBe('/mypage');
            await expect(page.getByTestId('pairing-approve-input')).toHaveCount(0);
        });

        test(
            `chaos: a 503 then a double tap approve exactly once, no stuck spinner (${lang})`,
            { tag: '@chaos' },
            async ({ page, shell, backend, shellPlatform, chaos }) => {
                shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
                const relay = phoneRelay(backend);

                await signInPhone(page, lang);
                await openApproveFromMy(page, lang);
                await page.getByTestId('pairing-approve-input').fill(CODE);
                const submit = page.getByTestId('pairing-approve-submit');
                await expect(submit).toBeEnabled();

                chaos.failHttp(`POST /pairings/${CHECK_ID}/approve`, { status: 503, times: 1 });
                await submit.click();
                await expect(page.getByTestId('pairing-approve-error')).toHaveText(t('pairing.approve.errors.unknown'));
                await expect(submit).toBeEnabled();
                expect(relay.approvals).toHaveLength(0);

                const lift = chaos.latency(1_500, { http: [`POST /pairings/${CHECK_ID}/approve`] });
                await submit.click();
                await submit.click({ force: true });
                lift();
                await expect(page.getByText(t('pairing.approve.approved'), { exact: true })).toBeVisible();
                chaos.recovered('one approval after a 503 and a double tap');
                expect(relay.approvals).toHaveLength(1);
            }
        );

        test(
            `chaos: offline at the tap, then online approves once (${lang})`,
            { tag: '@chaos' },
            async ({ page, shell, backend, shellPlatform, chaos }) => {
                shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
                const relay = phoneRelay(backend);

                await signInPhone(page, lang);
                await openApproveFromMy(page, lang);
                await page.getByTestId('pairing-approve-input').fill(CODE);
                const submit = page.getByTestId('pairing-approve-submit');
                await expect(submit).toBeEnabled();

                await chaos.offline();
                await submit.click();
                await expect(page.getByTestId('pairing-approve-error')).toBeVisible({ timeout: 20_000 });
                await expect(submit).toBeEnabled();
                await chaos.online();
                await submit.click();
                await expect(page.getByText(t('pairing.approve.approved'), { exact: true })).toBeVisible();
                chaos.recovered('one approval after coming back online');
                expect(relay.approvals).toHaveLength(1);
            }
        );

        test(`16 kinds, this device, another device signed out, Q8 and Q9 (${lang})`, async ({
            page,
            shell,
            backend,
            shellPlatform,
            evidence,
        }) => {
            shell.handle('OAuthLogin', () => ({ result: googleCredential(shellPlatform) }));
            const relay = phoneRelay(backend);
            const devices = [
                { id: 'me', name: 'iPhone', platform: 'ios', kind: 'mobile', presence: 'green', current: true },
                { id: 'tab', name: 'iPad', platform: 'ios', kind: 'mobile', presence: 'red', lastActiveAt: NOW - DAY },
                {
                    id: 'mac',
                    name: 'MacBook',
                    platform: 'macos',
                    kind: 'desktop',
                    presence: 'red',
                    lastActiveAt: NOW - 2 * DAY,
                },
                { id: 'web-1', name: 'Chrome', platform: 'web', kind: 'web', presence: 'green' },
            ];
            backend.useSocket({
                'user.list-device': () => ({ list: devices, total: devices.length }),
                'user.unlink-device': data => {
                    relay.unlinks.push(data);
                    const index = devices.findIndex(device => device.id === (data as { deviceId: string }).deviceId);
                    if (index >= 0) devices.splice(index, 1);
                    return { deviceId: (data as { deviceId: string }).deviceId };
                },
            });
            const pairings = [
                {
                    pairingId: 'p-web',
                    purpose: 'web',
                    deviceId: 'web-1',
                    client: { name: 'Chrome · macOS', platform: 'web' },
                    target: { type: 'relay' },
                    targets: ACCOUNT_TARGETS,
                    status: 'approved',
                    approvedAt: NOW - 3 * DAY,
                    claimedAt: NOW - 3 * DAY,
                },
                {
                    pairingId: 'p-waiting',
                    purpose: 'web',
                    client: { name: 'Safari · macOS', platform: 'web' },
                    target: { type: 'relay' },
                    status: 'approved',
                    approvedAt: NOW - 2 * DAY,
                },
                {
                    pairingId: 'p-cloud',
                    purpose: 'web',
                    client: { name: 'Edge · Windows', platform: 'web' },
                    target: { type: 'cloud', cloudId: '1000009' },
                    status: 'approved',
                    approvedAt: NOW - DAY,
                    claimedAt: NOW - DAY,
                },
            ];
            backend.useHttp({
                'GET /pairings': () => ({ list: pairings }),
                'POST /pairings/p-cloud/revoke': () => {
                    relay.revokes.push('p-cloud');
                    pairings.splice(
                        pairings.findIndex(item => item.pairingId === 'p-cloud'),
                        1
                    );
                    return { pairingId: 'p-cloud', status: 'revoked' };
                },
            });

            await signInPhone(page, lang);
            await openInApp(page, '/mypage/devices');
            await expect(page.getByTestId('device-row-me')).toContainText(t('pairing.devices.kind.phone'));
            await expect(page.getByTestId('device-row-me')).toContainText(t('pairing.devices.thisDevice'));
            await expect(page.getByTestId('device-row-tab')).toContainText(t('pairing.devices.kind.tablet'));
            await expect(page.getByTestId('device-row-tab')).toContainText('iPad');
            await expect(page.getByTestId('device-row-tab')).toContainText(
                t('pairing.devices.deviceNumber', { id: 'tab' })
            );
            await expect(page.getByTestId('device-row-mac')).toContainText(t('pairing.devices.kind.desktop'));
            await expect(page.getByTestId('device-row-mac')).toContainText('MacBook');
            await expect(page.getByTestId('pairing-row-p-web')).toContainText(t('pairing.devices.kind.web'));
            await expect(page.getByTestId('pairing-row-p-web')).toContainText(t('pairing.devices.viaQr'));
            await expect(page.getByTestId('pairing-row-p-waiting')).toContainText(t('pairing.devices.waiting'));
            await expect(page.getByTestId('device-row-web-1')).toHaveCount(0);
            await expect(page.getByTestId('pairing-row-p-web')).toContainText(t('pairing.devices.online'));
            await expect(page.getByTestId('device-unlink-tab')).toHaveText(terms.signOut);
            await expect(page.getByTestId('device-unlink-me')).toHaveCount(0);
            await evidence.shot(`${lang} 16 the signed-in devices`);

            await page.getByTestId('device-unlink-tab').click();
            const confirm = page.getByRole('alertdialog');
            await expect(confirm).toContainText(t('pairing.devices.confirmTitle'));
            await expect(confirm).toContainText(t('pairing.devices.signOutBody'));
            await confirm.getByRole('button', { name: terms.signOut }).click();
            await expect.poll(() => relay.unlinks).toEqual([{ deviceId: 'tab' }]);
            await expect(page.getByTestId('device-row-tab')).toHaveCount(0);

            await page.getByTestId('pairing-row-p-cloud').getByRole('button', { name: terms.signOut }).click();
            await expect(confirm).toContainText(t('pairing.devices.signOutCloudBody'));
            await confirm.getByRole('button', { name: terms.signOut }).click();
            await expect.poll(() => relay.revokes).toEqual(['p-cloud']);
            await expect(page.getByTestId('pairing-row-p-cloud')).toHaveCount(0);
            await expect(page.getByTestId('pairing-row-p-waiting')).toBeVisible();
        });
    });
}
