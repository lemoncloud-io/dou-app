import { chatSendSocket, DM_FIRST_MESSAGE, dmRoom, MINA, roomsSocket } from '../fixtures/rooms';
import { expect, test } from '../support/test';

test('a dash becomes a list as it is typed and goes out as markdown', async ({ page, backend, evidence }) => {
    const room = dmRoom();
    const relay = chatSendSocket([room]);
    backend.useSocket({ ...roomsSocket(backend, [room]), ...relay.handlers });
    await page.goto('/');
    await page.getByText(MINA.nick).first().click();
    await expect(page.getByText(DM_FIRST_MESSAGE)).toBeVisible();

    const field = page.getByRole('textbox', { name: 'Enter a message' });
    await field.click();
    await page.keyboard.type('- milk');
    // eslint-disable-next-line no-restricted-syntax -- checks the composer's rich-text markup itself
    await expect(field.locator('ul > li')).toHaveText(['milk']);
    await page.keyboard.type(' and **eggs**');
    // eslint-disable-next-line no-restricted-syntax -- checks the composer's rich-text markup itself
    await expect(field.locator('strong')).toHaveText('eggs');
    await evidence.shot('the dash became a bullet and the bold shows while typing');

    await page.getByRole('button', { name: 'Send', exact: true }).click();

    await expect.poll(() => relay.sends.map(send => send.content)).toEqual(['- milk and **eggs**']);
    // eslint-disable-next-line no-restricted-syntax -- checks the composer's rich-text markup itself
    await expect(field.locator('li, strong')).toHaveCount(0);
    await evidence.shot('sent as markdown, and the field is empty and plain again');
});
