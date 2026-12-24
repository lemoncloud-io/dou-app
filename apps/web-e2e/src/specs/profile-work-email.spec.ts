import { GUEST } from '../fixtures/guest';
import { home } from '../support/app';
import { expect, test } from '../support/test';

const ADDRESS = 'kim@company.example';

test('a work email is registered, copied and deleted from my profile, which shows each change on the way back', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    const relay = { email: undefined as string | undefined };
    const answer = () => ({
        id: GUEST.uid,
        name: 'Guest',
        ...(relay.email === undefined ? {} : { email: relay.email }),
    });
    backend.useSocket({
        'user.get-profile': answer,
        'user.update-profile': data => {
            relay.email = (data as { email: string }).email;
            return answer();
        },
    });
    shell.handle('CopyToClipboard', () => ({ copied: true }));
    await page.goto('/');
    await expect(home(page)).toBeVisible();
    shell.push('OnNavigate', { path: `/place/${GUEST.sid}/settings`, replace: false });
    await page.getByRole('button', { name: 'My profile' }).click();

    const register = page.getByRole('button', { name: /^Add a work email/ });
    await expect(register).toBeVisible();
    await evidence.shot('My profile before a work email is registered');

    await register.click();
    const field = page.getByRole('textbox', { name: 'Work email (optional)' });
    const done = page.getByRole('button', { name: 'Done' });
    await expect(field).toBeFocused();
    await field.fill('kim@company');
    await expect(done).toBeDisabled();
    await expect(page.getByText('Check the email address.')).toHaveCount(0);
    await field.blur();
    await expect(page.getByText('Check the email address.').first()).toBeInViewport({ ratio: 1 });
    await evidence.shot('A malformed address after leaving the field');

    await field.fill(ADDRESS);
    await done.click();
    await expect(page.getByText(ADDRESS, { exact: true })).toBeVisible();
    await expect(register).toBeHidden();
    expect(relay.email).toBe(ADDRESS);
    expect(backend.sent('profile.set')).toEqual([]);
    await evidence.shot('My profile with the work email');

    await page.getByRole('button', { name: 'Copy work email' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toHaveCount(1);
    expect(shell.received('CopyToClipboard')).toHaveLength(1);
    await evidence.shot('The address was copied');

    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('button', { name: 'Clear work email' }).click();
    await done.click();
    await expect(register).toBeVisible();
    expect(relay.email).toBe('');
});
