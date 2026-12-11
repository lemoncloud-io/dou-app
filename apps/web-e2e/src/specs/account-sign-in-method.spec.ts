import { guestProfile, registerDeviceAnswer } from '../fixtures/guest';
import { myTab } from '../support/app';
import { expect, test } from '../support/test';

test('an email sign-in on an account with only a phone linked says email on My page', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    let signedIn = false;
    const member = () => ({ ...registerDeviceAnswer(backend.deviceId), userRole: 'user' });
    backend.useHttp({ 'POST /oauth/login-user': () => ((signedIn = true), member()) });
    backend.useSocket({
        'auth.switch': () => (signedIn ? member() : registerDeviceAnswer(backend.deviceId)),
        'user.profile': () => {
            const profile = guestProfile(backend.deviceId);
            if (!signedIn) return profile;
            return {
                ...profile,
                roles: ['user'],
                $user: { ...profile.$user, name: 'Mina', userRole: 'user', link$: { phone: { hint: '1234' } } },
            };
        },
    });

    await page.goto('/');
    await expect(myTab(page)).toBeVisible();
    shell.push('OnNavigate', { path: '/mypage/login/email', replace: false });
    await page.getByPlaceholder('Enter your email').fill('mina@example.com');
    await page.getByPlaceholder('Enter your password').fill('pw-e2e');
    await page.getByTestId('login-email-submit').click();
    await expect.poll(() => backend.sent('user.profile').length).toBeGreaterThan(0);

    await myTab(page).click();
    const profile = page.getByTestId('mypage-signed-in');
    await expect(profile).toContainText('Signed in with Email');
    await expect(profile).not.toContainText('Phone number');
    await evidence.shot('My page after an email sign-in');
});
