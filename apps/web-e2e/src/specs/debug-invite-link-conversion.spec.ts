import { expect, test } from '../support/test';

const CODE = 'invt:1000072-2:e3faf0d0';
const TOKEN = Buffer.from(JSON.stringify({ c: CODE, a: 'uzjpiaey7a', s: 'dev' }), 'utf8').toString('base64url');
const ENCODED_LINK = `https://app-dev.chatic.io/i?t=${TOKEN}`;

test('the debug panel converts an encoded invite link and says when it was cut short', async ({ page, evidence }) => {
    await page.addInitScript(() => sessionStorage.setItem('chatic-debug-mode', 'true'));
    await page.goto('/');
    await page.getByRole('button', { name: 'Open debug panel' }).click();
    await page.getByRole('button', { name: /Invite link converter/ }).click();
    await page.getByRole('button', { name: 'expand' }).click();

    const input = page.getByRole('textbox', { name: 'Input link' });
    const convert = page.getByRole('button', { name: 'Convert and go' });
    await expect(convert).toBeDisabled();

    await input.fill(ENCODED_LINK.slice(0, -10));
    await expect(page.getByText('Could not read the t parameter.')).toBeVisible();
    await expect(convert).toBeDisabled();
    await evidence.shot('A link cut short is named as unreadable');

    await input.fill(ENCODED_LINK);
    const result = page.getByText(/^https:\/\/dou-dev\.chatic\.io\/\?code=/);
    await expect(result).toBeVisible();
    const converted = new URL(await result.innerText());
    expect(Object.fromEntries(converted.searchParams)).toEqual({
        code: CODE,
        provider: 'invite',
        version: '2',
        _backend: 'https://uzjpiaey7a.execute-api.ap-northeast-2.amazonaws.com/dev',
    });
    await expect(convert).toBeEnabled();
    await evidence.shot('An encoded invite link becomes the address the web opens');
});
