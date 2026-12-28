import type { Page } from '@playwright/test';

import { registerDeviceAnswer } from '../fixtures/guest';
import { pairedSession } from '../fixtures/pairing';
import { CLOUD, CLOUD_ROOM, cloudInvitePath, installCloud } from '../fixtures/cloud';
import {
    ANOTHER_ACCOUNT_LINKED,
    INVITED_PHONE,
    LINK_UNAVAILABLE,
    MEMBER_AS_ANOTHER_USER,
    installCloudAccess,
    seedDeviceCloud,
    type CloudAccessState,
} from '../fixtures/cloudAccess';
import { signedInMember } from '../fixtures/subscription';
import { appModuleUrl } from '../support/appModules';
import { currentPath, goBack, myTab } from '../support/app';
import type { FakeShell, ShellPlatform } from '../support/fake-shell/fakeShell';
import type { FakeBackend } from '../fixtures/backend';
import { expect, test } from '../support/test';

const COPY = {
    en: {
        acceptWithout: 'Accept without signing in',
        phonePlaceholder: 'Enter your phone number',
        codePlaceholder: 'Enter the code',
        sendCode: 'Send code',
        confirm: 'Confirm',
        cardTitle: 'Sign in to see these chats on your other devices too',
        cardButton: 'Sign in',
        close: 'Close',
        back: 'Back',
        screenTitle: 'Sign in',
        description: 'Signing in links the cloud below to your account.',
        cloudLabel: 'Cloud to link',
        phoneNote: "With a phone number, you'll get one more code.",
        google: 'Sign in with Google',
        apple: 'Sign in with Apple',
        phone: 'Sign in with phone number',
        linked: 'Linked to your account',
        failed: "We couldn't link it to your account. You can keep using it on this phone.",
        signInFailed: 'Sign in failed',
        oauthFailed: 'Social login failed.',
        deviceOnlyTag: 'Joined without signing in',
        switcher: 'Switch Cloud',
        signedOutList: '1 cloud joined without signing in',
        listSave: 'Link',
        sheetSave: (count: number) => (count === 1 ? 'Link 1 cloud' : `Link ${count} clouds`),
        rowSaved: 'Linked',
        rowBlocked:
            "Your account is already in this cloud, so it can't be linked. You can keep using it on this phone as before.",
        rowRetry: 'Connection lost',
        retryOne: 'Retry 1 cloud',
        later: 'Later',
        partial: (done: number, total: number) => `Linked ${done} of ${total}`,
    },
    ko: {
        acceptWithout: '로그인 없이 수락',
        phonePlaceholder: '휴대폰 번호를 입력해 주세요',
        codePlaceholder: '인증번호 입력',
        sendCode: '인증 요청',
        confirm: '확인',
        cardTitle: '로그인하면 다른 기기에서도 이 대화를 볼 수 있어요',
        cardButton: '로그인하기',
        close: '닫기',
        back: '뒤로',
        screenTitle: '로그인',
        description: '로그인하면 아래 클라우드가 계정에 연동됩니다.',
        cloudLabel: '연동할 클라우드',
        phoneNote: '휴대폰 번호로 하면 인증번호를 한 번 더 받습니다.',
        google: 'Google로 로그인',
        apple: 'Apple로 로그인',
        phone: '휴대폰 번호로 로그인',
        linked: '계정에 연동했어요',
        failed: '계정에 연동하지 못했어요. 이 휴대폰에서는 그대로 쓸 수 있어요.',
        signInFailed: '로그인 실패',
        oauthFailed: '소셜 로그인에 실패했습니다.',
        deviceOnlyTag: '로그인 없이 참여',
        switcher: '클라우드 전환',
        signedOutList: '로그인 없이 참여한 클라우드 1곳',
        listSave: '연동',
        sheetSave: (count: number) => `${count}곳 연동하기`,
        rowSaved: '연동 완료',
        rowBlocked: '내 계정으로 이미 들어가 있는 곳이라 연동할 수 없습니다. 이 휴대폰에서는 지금처럼 쓰면 됩니다.',
        rowRetry: '연결 끊김',
        retryOne: '1곳 다시 시도',
        later: '나중에',
        partial: (done: number, total: number) => `${total}곳 중 ${done}곳 연동됨`,
    },
} as const;

type Copy = (typeof COPY)[keyof typeof COPY];

const LANGS = [
    { lang: 'en', locale: 'en-US' },
    { lang: 'ko', locale: 'ko-KR' },
] as const;

const WIDTHS = [
    { name: 'mobile', viewport: undefined },
    { name: 'web', viewport: { width: 1280, height: 800 } },
] as const;

const SECOND = { id: '1000098', name: 'E2E Second Cloud' } as const;
const THIRD = { id: '1000097', name: 'E2E Third Cloud' } as const;

const STORE_MODULE = appModuleUrl('guestCloudStore');
const STORAGE_MODULE = appModuleUrl('storage');

const memoryStore = (page: Page) =>
    page.evaluate(async modulePath => {
        const mod = await import(/* @vite-ignore */ modulePath);
        const state = mod.useGuestCloudStore.getState();
        return { pendingSave: state.pendingSave, joins: Object.keys(state.joins), dismissed: state.homeCardDismissed };
    }, STORE_MODULE) as Promise<{ pendingSave: unknown; joins: string[]; dismissed: boolean }>;

const storedStore = (page: Page) =>
    page.evaluate(async modulePath => {
        const storage = await import(/* @vite-ignore */ modulePath);
        const raw = storage.deviceStore.get('chatic.invite.guest-clouds');
        return typeof raw === 'string' ? JSON.parse(raw) : null;
    }, STORAGE_MODULE) as Promise<{
        state?: { joins?: Record<string, unknown>; homeCardDismissed?: boolean; pendingSave?: unknown };
    } | null>;

const linkedAccountOf = (shell: FakeShell, id: string) =>
    shell.cache.entries('invitecloud').find(entry => entry.row.id === id)?.row.linkedAccount;

const googleSignIn = (shell: FakeShell, backend: FakeBackend, platform: ShellPlatform, answer = true) => {
    shell.handle('OAuthLogin', () => ({
        result: answer
            ? {
                  platform,
                  provider: 'google',
                  idToken: 'e2e-google-id-token',
                  accessToken: 'e2e-google-access-token',
              }
            : null,
    }));
    const verified: unknown[] = [];
    backend.useHttp({
        'POST /users/0/verify-native-token': request => {
            verified.push(request.postDataJSON());
            signedInMember(backend);
            const reply = registerDeviceAnswer(backend.deviceId);
            return {
                ...reply,
                userRole: 'user',
                account$: { id: reply.accountId, stereo: 'google', name: 'invitee@example.test' },
            };
        },
    });
    return verified;
};

for (const { lang, locale } of LANGS) {
    for (const width of WIDTHS) {
        test.describe(`${lang} ${width.name}`, () => {
            test.use({ locale, shellLanguage: lang, ...(width.viewport ? { viewport: width.viewport } : {}) });
            test.slow();
            const c: Copy = COPY[lang];

            const card = (page: Page) => page.getByTestId('home-cloud-move-card');
            const screen = (page: Page) => page.getByTestId('cloud-move-sign-in');
            const toast = (page: Page, text: string) => page.getByText(text, { exact: true });
            const saveSheet = (page: Page) =>
                page.getByRole('dialog').filter({ has: page.getByTestId('link-clouds-list') });

            const joinWithoutSignIn = async (page: Page, shell: FakeShell) => {
                shell.push('OnNavigate', { path: cloudInvitePath('E2EMOVE'), replace: false });
                await page.goto('/');
                await page.getByRole('button', { name: c.acceptWithout, exact: true }).click();
                await page.getByPlaceholder(c.phonePlaceholder).fill(INVITED_PHONE);
                await page.getByRole('button', { name: c.sendCode }).click();
                await page.getByPlaceholder(c.codePlaceholder).fill('123456');
                await page.getByRole('dialog').getByRole('button', { name: c.confirm, exact: true }).click();
                await expect.poll(() => currentPath(page)).toBe(`/channels/${CLOUD_ROOM.id}/room`);
            };

            const goHome = async (page: Page, shell: FakeShell) => {
                shell.push('OnNavigate', { path: '/', replace: false });
                await expect.poll(() => currentPath(page)).toBe('/');
            };

            const openMoveScreen = async (page: Page) => {
                await expect(card(page).getByText(c.cardTitle, { exact: true })).toBeVisible();
                await card(page).getByRole('button', { name: c.cardButton, exact: true }).click();
                await expect(screen(page).getByText(c.description, { exact: true })).toBeVisible();
                await expect(screen(page).getByText(c.cloudLabel, { exact: true })).toBeVisible();
                await expect(screen(page).getByText(CLOUD.name, { exact: true })).toBeVisible();
                await expect(screen(page).getByText(c.phoneNote, { exact: true })).toBeVisible();
            };

            const expectLinkedHome = async (page: Page, shell: FakeShell, access: CloudAccessState) => {
                await expect(toast(page, c.linked)).toBeVisible();
                await expect.poll(() => currentPath(page)).toBe('/');
                await expect(card(page)).toHaveCount(0);
                expect(access.linkGuests).toEqual([CLOUD.id]);
                await expect.poll(() => linkedAccountOf(shell, CLOUD.id)).toMatchObject({ state: 'account' });
                await expect.poll(async () => (await memoryStore(page)).joins).not.toContain(CLOUD.id);
                expect((await memoryStore(page)).pendingSave).toBeNull();
                await page.getByRole('banner').getByRole('button', { name: c.switcher, exact: true }).click();
                const list = page.getByRole('dialog');
                await expect(list.getByText(CLOUD.name).first()).toBeVisible();
                await expect(list.getByText(c.deviceOnlyTag, { exact: true })).toHaveCount(0);
                await expect(page.getByText(c.failed, { exact: true })).toHaveCount(0);
            };

            test('F google: the home card opens the sign-in screen and a Google sign-in links the cloud', async ({
                page,
                shell,
                backend,
                shellPlatform,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                const verified = googleSignIn(shell, backend, shellPlatform);

                await joinWithoutSignIn(page, shell);
                await expect(card(page)).toHaveCount(0);
                await goHome(page, shell);
                await openMoveScreen(page);
                await expect(screen(page).getByRole('button', { name: c.apple })).toHaveCount(
                    shellPlatform === 'ios' ? 1 : 0
                );
                await expect.poll(async () => (await memoryStore(page)).pendingSave).toBeNull();

                await screen(page).getByRole('button', { name: c.google }).click();
                expect((await shell.waitFor('OAuthLogin')).data).toEqual({ provider: 'google' });
                await expect.poll(() => verified.length).toBe(1);

                await expectLinkedHome(page, shell, access);
                expect((await storedStore(page))?.state?.pendingSave ?? null).toBeNull();
            });

            test('F apple: an Apple sign-in from the screen links the cloud', async ({
                page,
                shell,
                backend,
                shellPlatform,
            }) => {
                test.skip(shellPlatform !== 'ios', 'Apple sign-in is offered on iOS only');
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                shell.handle('OAuthLogin', () => ({
                    result: {
                        platform: 'ios',
                        provider: 'apple',
                        identityToken: 'e2e-apple-id-token',
                        user: 'e2e-apple-user',
                    },
                }));
                const verified: unknown[] = [];
                backend.useHttp({
                    'POST /users/0/verify-native-token': request => {
                        verified.push(request.postDataJSON());
                        signedInMember(backend);
                        const reply = registerDeviceAnswer(backend.deviceId);
                        return {
                            ...reply,
                            userRole: 'user',
                            account$: { id: reply.accountId, stereo: 'apple', name: 'invitee@example.test' },
                        };
                    },
                });

                await joinWithoutSignIn(page, shell);
                await goHome(page, shell);
                await openMoveScreen(page);
                await screen(page).getByRole('button', { name: c.apple }).click();

                await expect
                    .poll(() => verified)
                    .toEqual([expect.objectContaining({ provider: 'apple', identityToken: 'e2e-apple-id-token' })]);
                await expectLinkedHome(page, shell, access);
            });

            test('F phone: a phone sign-in from the screen takes the proved number and links the cloud', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                const logins: Record<string, unknown>[] = [];
                backend.useSocket({
                    'auth.link-account': data => {
                        const body = data as Record<string, unknown>;
                        logins.push(body);
                        if (body.step === 'send' || body.step === 'resend') return { expiredAt: Date.now() + 180_000 };
                        signedInMember(backend);
                        return { $token: pairedSession(backend.deviceId), isNew: false };
                    },
                });

                await joinWithoutSignIn(page, shell);
                await goHome(page, shell);
                await openMoveScreen(page);
                await screen(page).getByTestId('guest-sign-in-phone').click();
                const field = page.getByPlaceholder(c.phonePlaceholder).last();
                await expect(field).not.toHaveValue('');
                await expect.poll(() => logins.some(login => login.step === 'send')).toBe(true);
                await page.getByPlaceholder(c.codePlaceholder).last().fill('654321');

                const confirms = () => logins.filter(login => login.step === 'confirm');
                await expect.poll(() => confirms().length).toBe(1);
                expect(confirms()[0]).toMatchObject({ type: 'phone', mode: 'login', otp: '654321' });
                await expectLinkedHome(page, shell, access);
            });

            test('C: a closed card stays closed across a relaunch and a trip to a room, and My page still offers the cloud', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);

                await joinWithoutSignIn(page, shell);
                await goHome(page, shell);
                await expect(card(page)).toBeVisible();
                await card(page).getByRole('button', { name: c.close, exact: true }).click();
                await expect(card(page)).toHaveCount(0);
                await expect.poll(async () => (await storedStore(page))?.state?.homeCardDismissed).toBe(true);

                await page.reload();
                await expect(page.getByText(CLOUD.name).first()).toBeVisible();
                await expect(card(page)).toHaveCount(0);

                shell.push('OnNavigate', { path: `/channels/${CLOUD_ROOM.id}/room`, replace: false });
                await expect.poll(() => currentPath(page)).toBe(`/channels/${CLOUD_ROOM.id}/room`);
                await goHome(page, shell);
                await expect(page.getByText(CLOUD.name).first()).toBeVisible();
                await expect(card(page)).toHaveCount(0);

                await myTab(page).click();
                const list = page.getByTestId('device-only-clouds');
                await expect(list.getByText(c.signedOutList, { exact: true })).toBeVisible();
                await expect(list.getByText(CLOUD.name)).toBeVisible();
                await expect(list.getByRole('button', { name: c.listSave, exact: true })).toBeVisible();
                expect(access.linkGuests).toEqual([]);
            });

            test('B: back from the sign-in screen, by button and by the system back, links nothing and keeps the card', async ({
                page,
                shell,
                backend,
                shellPlatform,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);

                await joinWithoutSignIn(page, shell);
                await goHome(page, shell);
                await openMoveScreen(page);
                await screen(page).getByRole('button', { name: c.back, exact: true }).click();
                await expect.poll(() => currentPath(page)).toBe('/');
                await expect(card(page)).toBeVisible();

                await openMoveScreen(page);
                await goBack(page, shell, shellPlatform);
                await expect.poll(() => currentPath(page)).toBe('/');
                await expect(card(page)).toBeVisible();

                expect(access.linkGuests).toEqual([]);
                expect((await memoryStore(page)).pendingSave).toBeNull();
            });

            test('B cancel: closing the Google sheet keeps the screen usable with no toast, and a later sign-in elsewhere links nothing by itself', async ({
                page,
                shell,
                backend,
                shellPlatform,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                googleSignIn(shell, backend, shellPlatform, false);

                await joinWithoutSignIn(page, shell);
                await goHome(page, shell);
                await openMoveScreen(page);
                await screen(page).getByRole('button', { name: c.google }).click();
                await shell.waitFor('OAuthLogin');

                await expect(screen(page).getByRole('button', { name: c.google })).toBeEnabled();
                await expect(page.getByRole('alertdialog')).toHaveCount(0);
                await expect(page.getByText(c.oauthFailed, { exact: true })).toHaveCount(0);
                await expect(page.getByText(c.signInFailed, { exact: true })).toHaveCount(0);
                await screen(page).getByRole('button', { name: c.back, exact: true }).click();
                await expect.poll(() => currentPath(page)).toBe('/');
                await expect(card(page)).toBeVisible();
                expect((await memoryStore(page)).pendingSave).toBeNull();

                googleSignIn(shell, backend, shellPlatform);
                await myTab(page).click();
                await page
                    .getByTestId('device-only-clouds')
                    .getByRole('button', { name: c.listSave, exact: true })
                    .click();
                await expect(page.getByRole('dialog').getByRole('button', { name: c.google })).toBeVisible();
                expect(access.linkGuests).toEqual([]);
            });

            test('L1: a 409 on the card cloud says it stays on this phone, and the other cloud still links from the save screen', async ({
                page,
                shell,
                backend,
                shellPlatform,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.linkReplies[CLOUD.id] = [ANOTHER_ACCOUNT_LINKED];
                access.linkReplies[THIRD.id] = [MEMBER_AS_ANOTHER_USER];
                googleSignIn(shell, backend, shellPlatform);

                await joinWithoutSignIn(page, shell);
                seedDeviceCloud(shell, access, SECOND);
                seedDeviceCloud(shell, access, THIRD);
                await page.reload();
                await goHome(page, shell);
                await openMoveScreen(page);
                await screen(page).getByRole('button', { name: c.google }).click();

                await expect(toast(page, c.failed)).toBeVisible();
                await expect(toast(page, c.linked)).toHaveCount(0);
                await expect(toast(page, c.failed)).toBeHidden({ timeout: 10_000 });
                const sheet = saveSheet(page);
                await expect(sheet.getByText(SECOND.name)).toBeVisible();
                await expect(sheet.getByText(THIRD.name)).toBeVisible();
                await expect(sheet.getByText(CLOUD.name)).toHaveCount(0);
                await sheet.getByRole('button', { name: c.sheetSave(2), exact: true }).click();

                await expect(sheet.getByText(c.partial(1, 2), { exact: true }).first()).toBeVisible();
                await expect(sheet.getByRole('listitem').filter({ hasText: SECOND.name })).toContainText(c.rowSaved);
                await expect(sheet.getByRole('listitem').filter({ hasText: THIRD.name })).toContainText(c.rowBlocked);
                await expect(sheet.getByRole('button', { name: c.retryOne })).toHaveCount(0);
                expect([...access.linkGuests].sort()).toEqual([CLOUD.id, SECOND.id, THIRD.id].sort());
                expect(access.linkGuests.filter(id => id === CLOUD.id)).toHaveLength(1);
                await expect.poll(() => linkedAccountOf(shell, CLOUD.id)).toMatchObject({ state: 'other' });
                await expect.poll(() => linkedAccountOf(shell, SECOND.id)).toMatchObject({ state: 'account' });
                expect(linkedAccountOf(shell, THIRD.id)).toBeUndefined();

                await sheet.getByRole('button', { name: c.close, exact: true }).last().click();
                shell.push('OnNavigate', { path: `/channels/${CLOUD_ROOM.id}/room`, replace: false });
                await expect(page.getByRole('textbox').last()).toBeVisible();
            });

            test('L4: a 503 on one cloud leaves only that row to retry, and the retry links it once', async ({
                page,
                shell,
                backend,
                shellPlatform,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.linkReplies[SECOND.id] = [LINK_UNAVAILABLE];
                googleSignIn(shell, backend, shellPlatform);

                await joinWithoutSignIn(page, shell);
                seedDeviceCloud(shell, access, SECOND);
                seedDeviceCloud(shell, access, THIRD);
                await page.reload();
                await goHome(page, shell);
                await openMoveScreen(page);
                await screen(page).getByRole('button', { name: c.google }).click();

                await expect(toast(page, c.linked)).toBeVisible();
                await expect(toast(page, c.linked)).toBeHidden({ timeout: 10_000 });
                const sheet = saveSheet(page);
                await sheet.getByRole('button', { name: c.sheetSave(2), exact: true }).click();
                await expect(sheet.getByRole('listitem').filter({ hasText: SECOND.name })).toContainText(c.rowRetry);
                await expect(sheet.getByRole('listitem').filter({ hasText: THIRD.name })).toContainText(c.rowSaved);
                const retry = sheet.getByRole('button', { name: c.retryOne, exact: true });
                await expect(retry).toBeEnabled();

                await retry.click();
                await expect(saveSheet(page)).toHaveCount(0);
                expect(access.linkGuests.filter(id => id === CLOUD.id)).toHaveLength(1);
                expect(access.linkGuests.filter(id => id === THIRD.id)).toHaveLength(1);
                expect(access.linkGuests.filter(id => id === SECOND.id)).toHaveLength(2);
                await expect.poll(() => linkedAccountOf(shell, SECOND.id)).toMatchObject({ state: 'account' });
            });

            test('L4 card: a 503 on the card cloud says it was not linked and My page still offers it', async ({
                page,
                shell,
                backend,
                shellPlatform,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.linkReplies[CLOUD.id] = [LINK_UNAVAILABLE];
                googleSignIn(shell, backend, shellPlatform);

                await joinWithoutSignIn(page, shell);
                await goHome(page, shell);
                await openMoveScreen(page);
                await screen(page).getByRole('button', { name: c.google }).click();

                await expect(toast(page, c.failed)).toBeVisible();
                await expect.poll(() => currentPath(page)).toBe('/');
                expect(access.linkGuests).toEqual([CLOUD.id]);
                expect(linkedAccountOf(shell, CLOUD.id)).toBeUndefined();
                expect((await memoryStore(page)).joins).toContain(CLOUD.id);
            });

            test('S: a signed-in app start with a device-only cloud left does not open the link screen', async ({
                page,
                shell,
                backend,
                shellPlatform,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                googleSignIn(shell, backend, shellPlatform);

                await joinWithoutSignIn(page, shell);
                seedDeviceCloud(shell, access, SECOND);
                await page.reload();
                await goHome(page, shell);
                await openMoveScreen(page);
                await screen(page).getByRole('button', { name: c.google }).click();
                await expect(toast(page, c.linked)).toBeVisible();
                await expect(saveSheet(page).getByText(SECOND.name)).toBeVisible();
                await saveSheet(page).getByRole('button', { name: c.later, exact: true }).click();
                await expect(saveSheet(page)).toHaveCount(0);

                await page.reload();
                await expect(page.getByText(CLOUD.name).first()).toBeVisible();
                await myTab(page).click();
                await expect(page.getByTestId('device-only-move-row')).toBeVisible();
                await expect(saveSheet(page)).toHaveCount(0);
                expect(access.linkGuests).toEqual([CLOUD.id]);
            });
        });
    }
}
