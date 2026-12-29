import { home } from '../support/app';
import { expect, test } from '../support/test';

const EMAIL = 'mina@user.test';
const CODE = '123456';
const PASSWORD = 'Orange-1234';

test('signing up by email sends the typed code again with the password', async ({ page, backend, evidence }) => {
    const asked: Record<string, unknown>[] = [];
    backend.useHttp({
        'POST /oauth/verify-alias': request => {
            asked.push(request.postDataJSON());
            return {};
        },
    });
    await page.goto('/');
    await expect(home(page)).toBeVisible();

    await page.goto('/account/signup');
    await page.getByRole('textbox', { name: 'dou@email.com' }).fill(EMAIL);
    await page.getByRole('button', { name: 'Verify Email' }).click();

    await expect(page.getByRole('heading', { name: 'Enter Verification Code' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Verification code 1' }).click();
    await page.keyboard.type(CODE);

    await expect(page.getByRole('heading', { name: 'Set Password' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Enter your password', exact: true }).fill(PASSWORD);
    await page.getByRole('textbox', { name: 'Re-enter your password' }).fill(PASSWORD);
    await evidence.shot('Password screen, filled in');
    await page.getByRole('button', { name: 'Complete' }).click();

    await expect(page.getByText('Sign up completed', { exact: true })).toBeVisible();
    expect(asked.map(({ step }) => step)).toEqual(['send', 'check', 'confirm']);
    expect(asked[2]).toMatchObject({ mode: 'signup', alias: EMAIL, code: CODE, password: PASSWORD });
});
