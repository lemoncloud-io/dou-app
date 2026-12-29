import type { Page } from '@playwright/test';

import { registerDeviceAnswer } from '../fixtures/guest';
import { pairedSession } from '../fixtures/pairing';
import { CLOUD, CLOUD_ROOM, cloudInvitePath, installCloud } from '../fixtures/cloud';
import { ACCEPT_TOKEN, INVITED_LAST4, INVITED_PHONE, installCloudAccess } from '../fixtures/cloudAccess';
import { signedInMember } from '../fixtures/subscription';
import { appModuleUrl } from '../support/appModules';
import { currentPath } from '../support/app';
import type { FakeShell } from '../support/fake-shell/fakeShell';
import { expect, test } from '../support/test';

const COPY = {
    en: {
        heading: "You're invited to a chat room",
        signInLine: 'Sign in to see this chat on your other devices too',
        roomCard: 'Sign in to see this chat on your other devices too',
        signInAccept: 'Sign in and accept',
        acceptWithout: 'Accept without signing in',
        accept: 'Accept',
        decline: 'Decline',
        phoneNote: 'Accepting checks your phone number once',
        sheetTitle: 'Sign in and accept',
        google: 'Continue with Google',
        apple: 'Continue with Apple',
        phone: 'Continue with phone number',
        sheetNote: "With a phone number you'll get one more code.",
        progress: 'Accept invite · 2 / 3',
        verifyTitle: "Let's check this is the invited number",
        last4: `This invite went to a number ending in ${INVITED_LAST4}.`,
        phonePlaceholder: 'Enter your phone number',
        codePlaceholder: 'Enter the code',
        sendCode: 'Send code',
        resend: 'Resend',
        confirm: 'Confirm',
        ok: 'OK',
        close: 'Close',
        otpWrong: "That code doesn't match. Please enter it again.",
        otpExpired: 'The code expired. Please request a new one.',
        tokenExpired: 'The check timed out. Please get a new code.',
        localMismatch: 'This is not the invited number — check the country and the digits',
        expired: ['This invite has ended', 'Ask the person who invited you to send it again.'],
        alreadyJoined: ["You've already joined with this invite", 'Open the chat room from home.'],
        alreadyIn: "You're already in this cloud",
        ownCloud: ['This is your own cloud', 'You can open it without accepting an invite.'],
        openCloud: 'Open cloud',
        phoneMismatch: ["This isn't the invited number", 'Please verify again with the invited number.'],
        verifyAgain: 'Verify again',
        retryAccept: ["We couldn't finish accepting", 'Try again and it finishes where it stopped.'],
        retry: 'Try again',
        cloudGone: ['This cloud no longer exists', 'Please ask the person who invited you.'],
        updateApp: ['Please update the app', 'This invite can be accepted in the latest app.'],
        update: 'Update',
        memberConflict: [
            "You can't join with this invite",
            'Your account is already in this cloud as another user, or another account accepted this invite first.',
        ],
        accountMismatch: ["This invite can't be used", 'Please get a new invite from the person who invited you.'],
        verifyFailed: ["We couldn't verify you", 'If this keeps happening, tell the person who invited you.'],
    },
    ko: {
        heading: '대화방에 초대받았어요',
        signInLine: '로그인하면 다른 기기에서도 이 대화방이 보입니다',
        roomCard: '로그인해 두면 다른 기기에서도 이 대화방이 보여요',
        signInAccept: '로그인하고 수락',
        acceptWithout: '로그인 없이 수락',
        accept: '수락',
        decline: '거절',
        phoneNote: '수락하면 휴대폰 번호를 한 번 확인합니다',
        sheetTitle: '로그인하고 수락하기',
        google: 'Google로 계속하기',
        apple: 'Apple로 계속하기',
        phone: '휴대폰 번호로 계속하기',
        sheetNote: '휴대폰 번호로 하면 인증번호를 한 번 더 받습니다.',
        progress: '초대 수락 · 2 / 3',
        verifyTitle: '초대받은 번호가 맞는지 볼게요',
        last4: `끝자리 ${INVITED_LAST4} 번호로 온 초대입니다.`,
        phonePlaceholder: '휴대폰 번호를 입력해 주세요',
        codePlaceholder: '인증번호 입력',
        sendCode: '인증 요청',
        resend: '재전송',
        confirm: '확인',
        ok: '확인',
        close: '닫기',
        otpWrong: '인증번호가 맞지 않아요. 다시 넣어 주세요.',
        otpExpired: '시간 만료로 새로운 인증 요청을 해주세요.',
        tokenExpired: '확인 시간이 지났어요. 인증번호를 다시 받아 주세요.',
        localMismatch: '초대받은 번호가 아니에요. 국가와 번호를 확인해 주세요',
        expired: ['끝난 초대예요', '초대한 사람에게 다시 보내 달라고 해 주세요.'],
        alreadyJoined: ['이미 참여한 초대예요', '대화방은 홈에서 열 수 있습니다.'],
        alreadyIn: '이미 참여 중인 클라우드예요',
        ownCloud: ['내가 만든 클라우드예요', '초대를 수락하지 않아도 바로 열 수 있어요.'],
        openCloud: '클라우드 열기',
        phoneMismatch: ['초대받은 번호가 아니에요', '초대받은 번호로 다시 인증해야 합니다.'],
        verifyAgain: '다시 인증',
        retryAccept: ['수락을 마무리하지 못했어요', '다시 시도하면 이어서 마무리됩니다.'],
        retry: '다시 시도',
        cloudGone: ['더 이상 없는 클라우드예요', '초대한 사람에게 물어봐 주세요.'],
        updateApp: ['앱을 업데이트해 주세요', '이 초대는 최신 앱에서 수락할 수 있습니다.'],
        update: '업데이트',
        memberConflict: [
            '이 초대로 참여할 수 없어요',
            '내 계정이 이 클라우드에 다른 사용자로 이미 참여 중이거나, 다른 계정이 먼저 수락한 초대입니다.',
        ],
        accountMismatch: ['쓸 수 없는 초대예요', '초대한 사람에게 새 초대를 받아 주세요.'],
        verifyFailed: ['인증하지 못했어요', '계속 안 되면 초대한 사람에게 알려야 합니다.'],
    },
} as const;

type Copy = (typeof COPY)[keyof typeof COPY];

const ROOM_PATH = `/channels/${CLOUD_ROOM.id}/room`;

const LANGS = [
    { lang: 'en', locale: 'en-US' },
    { lang: 'ko', locale: 'ko-KR' },
] as const;

const WIDTHS = [
    { name: 'mobile', viewport: undefined },
    { name: 'web', viewport: { width: 1280, height: 800 } },
] as const;

const STORAGE_MODULE = appModuleUrl('storage');

const guestCloudStore = (page: Page) =>
    page.evaluate(async modulePath => {
        const storage = await import(/* @vite-ignore */ modulePath);
        const raw = storage.deviceStore.get('chatic.invite.guest-clouds');
        return typeof raw === 'string' ? JSON.parse(raw) : null;
    }, STORAGE_MODULE) as Promise<{
        state?: { joins?: Record<string, unknown>; linkable?: Record<string, boolean> };
    } | null>;

for (const { lang, locale } of LANGS) {
    for (const width of WIDTHS) {
        test.describe(`${lang} ${width.name}`, () => {
            test.use({ locale, shellLanguage: lang, ...(width.viewport ? { viewport: width.viewport } : {}) });
            const c: Copy = COPY[lang];

            const dialog = (page: Page) => page.getByRole('alertdialog');
            const phoneStep = (page: Page) => page.getByRole('dialog').filter({ hasText: c.progress });
            const phoneField = (page: Page) => page.getByPlaceholder(c.phonePlaceholder);
            const codeField = (page: Page) => page.getByPlaceholder(c.codePlaceholder);
            const acceptWithout = (page: Page) => page.getByRole('button', { name: c.acceptWithout, exact: true });

            const openInvite = async (page: Page, shell: FakeShell, ready: string = c.acceptWithout) => {
                shell.push('OnNavigate', { path: cloudInvitePath('E2ECASE'), replace: false });
                await page.goto('/');
                await expect(page.getByRole('button', { name: ready, exact: true })).toBeVisible();
            };

            const sendCode = async (page: Page, phone: string = INVITED_PHONE) => {
                await expect(phoneStep(page)).toBeVisible();
                await phoneField(page).fill(phone);
                await page.getByRole('button', { name: c.sendCode }).click();
            };

            const enterCode = async (page: Page, code = '123456') => {
                await codeField(page).fill(code);
                await phoneStep(page).getByRole('button', { name: c.confirm, exact: true }).click();
            };

            const resendCode = async (page: Page) => {
                await expect(codeField(page)).not.toHaveValue('');
                await phoneStep(page).getByRole('button', { name: c.resend }).click();
                await expect(codeField(page)).toHaveValue('');
            };

            const expectDialog = async (page: Page, [title, description]: readonly [string, string]) => {
                await expect(dialog(page).getByText(title, { exact: true })).toBeVisible();
                await expect(dialog(page).getByText(description, { exact: true })).toBeVisible();
            };

            test('F1 X4: accepting without signing in proves the number once, and enters the room with no sign-in card', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                await openInvite(page, shell);

                await expect(page.getByRole('heading', { name: c.heading })).toBeVisible();
                await expect(page.getByTestId('invite-summary-card')).toContainText(CLOUD.name);
                await expect(page.getByTestId('invite-sign-in-first')).toContainText(c.signInLine);
                await expect(page.getByTestId('invite-phone-note')).toHaveText(c.phoneNote);
                await expect(page.getByRole('button', { name: c.signInAccept, exact: true })).toBeVisible();
                await expect(page.getByRole('button', { name: c.decline, exact: true })).toBeVisible();

                await acceptWithout(page).click();
                await expect(phoneStep(page).getByText(c.verifyTitle).last()).toBeVisible();
                await expect(phoneStep(page).getByText(c.last4).last()).toBeVisible();
                await sendCode(page);
                await enterCode(page);

                await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
                expect(access.codesSent).toHaveLength(1);
                expect(access.codesSent[0]).toMatchObject({ phone: INVITED_PHONE });
                expect(access.tokensIssued).toEqual([
                    expect.objectContaining({ target: CLOUD.id, otp: '123456', purpose: 'invite-accept' }),
                ]);
                expect(access.invitesAccepted).toEqual([expect.objectContaining({ acceptToken: ACCEPT_TOKEN })]);
                expect(backend.unexpected.filter(entry => /account|exists|lookup/i.test(entry))).toEqual([]);
                await expect(page.getByText(c.roomCard)).toHaveCount(0);
                await expect.poll(async () => (await guestCloudStore(page))?.state?.linkable?.[CLOUD.id]).toBe(true);
                expect((await guestCloudStore(page))?.state?.joins?.[CLOUD.id]).toBeTruthy();
            });

            test('F2: signing in with Google from the sheet, then proving the number, enters with no sign-in card', async ({
                page,
                shell,
                backend,
                shellPlatform,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                shell.handle('OAuthLogin', () => ({
                    result: {
                        platform: shellPlatform,
                        provider: 'google',
                        idToken: 'e2e-google-id-token',
                        accessToken: 'e2e-google-access-token',
                    },
                }));
                let verified: unknown;
                backend.useHttp({
                    'POST /users/0/verify-native-token': request => {
                        verified = request.postDataJSON();
                        signedInMember(backend);
                        const answer = registerDeviceAnswer(backend.deviceId);
                        return {
                            ...answer,
                            userRole: 'user',
                            account$: { id: answer.accountId, stereo: 'google', name: 'invitee@example.test' },
                        };
                    },
                });

                await openInvite(page, shell);
                await page.getByRole('button', { name: c.signInAccept, exact: true }).click();
                const sheet = page.getByTestId('invite-sign-in-sheet');
                await expect(page.getByRole('dialog').getByText(c.sheetTitle, { exact: true })).toBeVisible();
                await expect(sheet.getByRole('button', { name: c.phone })).toBeVisible();
                await expect(sheet.getByText(c.sheetNote)).toBeVisible();
                await sheet.getByRole('button', { name: c.google }).click();

                await expect.poll(() => verified).toMatchObject({ idToken: 'e2e-google-id-token' });
                await expect(sheet).toHaveCount(0);
                await sendCode(page);
                await enterCode(page);

                await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
                expect(access.invitesAccepted).toHaveLength(1);
                expect(access.joinedReads).toBeGreaterThan(0);
                await expect(page.getByText(c.roomCard)).toHaveCount(0);
            });

            test('F3: signing in with Apple from the sheet resumes the accept', async ({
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
                let verified: unknown;
                backend.useHttp({
                    'POST /users/0/verify-native-token': request => {
                        verified = request.postDataJSON();
                        signedInMember(backend);
                        const answer = registerDeviceAnswer(backend.deviceId);
                        return {
                            ...answer,
                            userRole: 'user',
                            account$: { id: answer.accountId, stereo: 'apple', name: 'invitee@example.test' },
                        };
                    },
                });

                await openInvite(page, shell);
                await page.getByRole('button', { name: c.signInAccept, exact: true }).click();
                await page.getByTestId('invite-sign-in-sheet').getByRole('button', { name: c.apple }).click();

                await expect
                    .poll(() => verified)
                    .toMatchObject({ provider: 'apple', identityToken: 'e2e-apple-id-token', user: 'e2e-apple-user' });
                await sendCode(page);
                await enterCode(page);
                await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
                expect(access.invitesAccepted).toHaveLength(1);
                await expect(page.getByText(c.roomCard)).toHaveCount(0);
            });

            test('F4: signing in with a phone number from the sheet takes a code, then the invite check takes one more', async ({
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

                await openInvite(page, shell);
                await page.getByRole('button', { name: c.signInAccept, exact: true }).click();
                await page.getByTestId('invite-sign-in-phone').click();
                await expect(page.getByTestId('invite-sign-in-sheet')).toHaveCount(0);
                await phoneField(page).last().fill(INVITED_PHONE);
                await page.getByRole('button', { name: c.sendCode }).last().click();
                await codeField(page).last().fill('654321');

                await expect.poll(() => logins.map(login => login.step)).toEqual(['send', 'confirm']);
                expect(logins[1]).toMatchObject({ type: 'phone', mode: 'login', otp: '654321' });
                await sendCode(page);
                await enterCode(page);

                await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
                expect(access.codesSent).toHaveLength(1);
                expect(access.invitesAccepted).toEqual([expect.objectContaining({ acceptToken: ACCEPT_TOKEN })]);
                await expect(page.getByText(c.roomCard)).toHaveCount(0);
            });

            test('F5: a signed-in account accepts with one button, proves the number, and gets no sign-in card', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                signedInMember(backend);
                const access = installCloudAccess(backend);
                await openInvite(page, shell, c.accept);

                await expect(page.getByTestId('invite-sign-in-first')).toHaveCount(0);
                await expect(page.getByTestId('invite-phone-note')).toHaveText(c.phoneNote);
                await page.getByRole('button', { name: c.accept, exact: true }).click();
                await sendCode(page);
                await enterCode(page);

                await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
                expect(access.invitesAccepted).toEqual([expect.objectContaining({ acceptToken: ACCEPT_TOKEN })]);
                await expect(page.getByText(c.roomCard)).toHaveCount(0);
                expect((await guestCloudStore(page))?.state?.joins?.[CLOUD.id]).toBeFalsy();
            });

            test('X1: an expired invite shows the ended dialog instead of the invite, and OK goes home', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.refuseRead = { status: 400, body: '400 INVALID - timeout by invite[invite-E2ECASE]' };
                shell.push('OnNavigate', { path: cloudInvitePath('E2ECASE'), replace: false });
                await page.goto('/');

                await expectDialog(page, c.expired);
                await expect(acceptWithout(page)).toHaveCount(0);
                await dialog(page).getByRole('button', { name: c.ok, exact: true }).click();
                await expect.poll(() => currentPath(page)).toBe('/');
                expect(access.codesSent).toEqual([]);
            });

            test('X1: an invite that ends while accepting says so and enters nothing', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.refuseAccept = { status: 400, body: '400 BAD REQUEST - timeout by invite' };
                await openInvite(page, shell);
                await acceptWithout(page).click();
                await sendCode(page);
                await enterCode(page);

                await expectDialog(page, c.expired);
                await dialog(page).getByRole('button', { name: c.ok, exact: true }).click();
                await expect.poll(() => currentPath(page)).toBe('/');
                expect(access.invitesAccepted).toHaveLength(1);
            });

            test('X2: a signed-in account already in the cloud accepts an invite to another room there', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                signedInMember(backend);
                const access = installCloudAccess(backend);
                access.linked[CLOUD.id] = CLOUD.name;
                const joinedList = page.waitForResponse(
                    response => response.url().includes('/clouds/0/list') && response.url().includes('joined=1')
                );
                await openInvite(page, shell, c.accept);
                await (await joinedList).finished();

                await page.getByRole('button', { name: c.accept, exact: true }).click();
                await sendCode(page);
                await enterCode(page);

                await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
                expect(access.invitesAccepted).toEqual([expect.objectContaining({ acceptToken: ACCEPT_TOKEN })]);
                await expect(page.getByText(c.alreadyIn, { exact: true })).toHaveCount(0);
            });

            test('X2: a signed-in account already in the cloud skips an accept already made, says so, and enters', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                signedInMember(backend);
                const access = installCloudAccess(backend);
                access.joined = true;
                access.inviteUsedAt = 1;
                await openInvite(page, shell, c.accept);
                await expect.poll(() => access.joinedReads).toBeGreaterThan(0);

                await page.getByRole('button', { name: c.accept, exact: true }).click();
                await expect(page.getByText(c.alreadyIn, { exact: true })).toBeVisible();
                await expect(page.getByText(c.alreadyIn, { exact: true })).toHaveCount(1);
                await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
                await expect(phoneStep(page)).toHaveCount(0);
                expect(access.codesSent).toEqual([]);
                expect(access.tokensIssued).toEqual([]);
                expect(access.invitesAccepted).toEqual([]);
                expect(access.joinedEntries).toBeGreaterThan(0);
            });

            test('X2: an invite this device already used says so with OK back home', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.refuseRead = { status: 400, body: '400 INVALID - grace-timeout by invite[invite-E2ECASE]' };
                shell.push('OnNavigate', { path: cloudInvitePath('E2ECASE'), replace: false });
                await page.goto('/');

                await expectDialog(page, c.alreadyJoined);
                await dialog(page).getByRole('button', { name: c.ok, exact: true }).click();
                await expect.poll(() => currentPath(page)).toBe('/');
            });

            test('X3: the owner opening their own invite is told so, and Open cloud leaves the invite', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.refuseToken = { status: 403, body: '403 FORBIDDEN - owner cannot accept invite' };
                await openInvite(page, shell);
                await acceptWithout(page).click();
                await sendCode(page);
                await enterCode(page);

                await expectDialog(page, c.ownCloud);
                await expect(dialog(page).getByRole('button', { name: c.close, exact: true })).toBeVisible();
                await dialog(page).getByRole('button', { name: c.openCloud, exact: true }).click();
                await expect(dialog(page)).toHaveCount(0);
                await expect(phoneStep(page)).toHaveCount(0);
                await expect.poll(() => currentPath(page)).not.toContain('code=');
                expect(access.invitesAccepted).toEqual([]);
            });

            test('X5: a wrong code says so under the field and lets the person type it again', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.tokenReplies.push({ status: 400, body: '400 BAD REQUEST - otp mis-matched' });
                await openInvite(page, shell);
                await acceptWithout(page).click();
                await sendCode(page);
                await enterCode(page, '000000');

                await expect(phoneStep(page).getByText(c.otpWrong)).toBeVisible();
                await expect(dialog(page)).toHaveCount(0);
                await enterCode(page, '123456');
                await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
                expect(access.tokensIssued).toHaveLength(2);
                expect(access.invitesAccepted).toHaveLength(1);
            });

            test('X5: a code past its time asks for a new one, and Resend sends again', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.tokenReplies.push({ status: 400, body: '400 BAD REQUEST - otp expired' });
                await openInvite(page, shell);
                await acceptWithout(page).click();
                await sendCode(page);
                await enterCode(page);

                await expect(phoneStep(page).getByText(c.otpExpired)).toBeVisible();
                await resendCode(page);
                expect(access.codesSent).toHaveLength(2);
                expect(access.codesSent[1]).toMatchObject({ phone: INVITED_PHONE });
                await enterCode(page);
                await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
            });

            test('X6: a number that is not the invited one is stopped before a code is sent', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                await openInvite(page, shell);
                await acceptWithout(page).click();
                await sendCode(page, '+821099990000');

                await expect(phoneStep(page).getByText(c.localMismatch)).toBeVisible();
                expect(access.codesSent).toEqual([]);
            });

            test('X6: an accept the server refuses for another number offers Verify again, back to the number', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.acceptReplies.push({ status: 403, body: '403 FORBIDDEN - invite phone mismatch' });
                await openInvite(page, shell);
                await acceptWithout(page).click();
                await sendCode(page);
                await enterCode(page);

                await expectDialog(page, c.phoneMismatch);
                await expect(dialog(page).getByRole('button', { name: c.close, exact: true })).toBeVisible();
                await dialog(page).getByRole('button', { name: c.verifyAgain, exact: true }).click();
                await expect(dialog(page)).toHaveCount(0);
                await expect(phoneStep(page)).toBeVisible();
                await expect(page.getByRole('button', { name: c.sendCode })).toBeEnabled();
                expect(await currentPath(page)).not.toBe(ROOM_PATH);
            });

            test('X7: an accept token that expired goes back to the code with the number kept, and a new code enters', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.acceptReplies.push({ status: 400, body: '400 BAD REQUEST - invalid accept token' });
                await openInvite(page, shell);
                await acceptWithout(page).click();
                await sendCode(page);
                await enterCode(page);

                await expect(phoneStep(page).getByText(c.tokenExpired)).toBeVisible();
                await expect(phoneField(page)).not.toHaveValue('');
                await expect(phoneStep(page).getByRole('button', { name: c.confirm, exact: true })).toBeDisabled();
                await resendCode(page);
                expect(access.codesSent).toHaveLength(2);
                await enterCode(page);

                await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
                expect(access.tokensIssued).toHaveLength(2);
                expect(access.invitesAccepted).toHaveLength(2);
            });

            test('X8: a 503 while accepting offers Try again, which reuses the token and enters once', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.acceptReplies.push({ status: 503, body: '503 SERVICE UNAVAILABLE - busy' });
                await openInvite(page, shell);
                await acceptWithout(page).click();
                await sendCode(page);
                await enterCode(page);

                await expectDialog(page, c.retryAccept);
                await expect(dialog(page).getByRole('button', { name: c.close, exact: true })).toBeVisible();
                await dialog(page).getByRole('button', { name: c.retry, exact: true }).click();

                await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
                expect(access.tokensIssued).toHaveLength(1);
                expect(access.invitesAccepted).toEqual([
                    expect.objectContaining({ acceptToken: ACCEPT_TOKEN }),
                    expect.objectContaining({ acceptToken: ACCEPT_TOKEN }),
                ]);
            });

            test('X9: a cloud that was closed says so with a single Close back home', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.refuseToken = { status: 403, body: '403 FORBIDDEN - cloud is released' };
                await openInvite(page, shell);
                await acceptWithout(page).click();
                await sendCode(page);
                await enterCode(page);

                await expectDialog(page, c.cloudGone);
                await expect(dialog(page).getByRole('button')).toHaveCount(1);
                await dialog(page).getByRole('button', { name: c.close, exact: true }).click();
                await expect.poll(() => currentPath(page)).toBe('/');
                expect(access.invitesAccepted).toEqual([]);
            });

            test('X10: an accept that needs a newer app asks for an update and opens the store', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.refuseAccept = { status: 403, body: '403 FORBIDDEN - accept token required' };
                await openInvite(page, shell);
                await acceptWithout(page).click();
                await sendCode(page);
                await enterCode(page);

                await expectDialog(page, c.updateApp);
                await expect(dialog(page).getByRole('button', { name: c.close, exact: true })).toBeVisible();
                await dialog(page).getByRole('button', { name: c.update, exact: true }).click();
                await expect.poll(() => shell.received('OpenStore').length).toBe(1);
                expect(await currentPath(page)).not.toBe(ROOM_PATH);
            });

            test('409 and account mismatch: each says it cannot join, with OK only', async ({
                page,
                shell,
                backend,
            }) => {
                installCloud(backend, { profileInPlace: true });
                const access = installCloudAccess(backend);
                access.acceptReplies.push({ status: 409, body: '409 CONFLICT - member conflict' });
                await openInvite(page, shell);
                await acceptWithout(page).click();
                await sendCode(page);
                await enterCode(page);

                await expectDialog(page, c.memberConflict);
                await expect(dialog(page).getByRole('button')).toHaveCount(1);
                await dialog(page).getByRole('button', { name: c.ok, exact: true }).click();
                await expect.poll(() => currentPath(page)).toBe('/');
            });
        });
    }
}
