import type { Locator, Page } from '@playwright/test';

import { composer, deleteMessage, marker, message, pressMessageButton } from '../support/app';
import { expect, test } from '../support/test';

const sent = async (page: Page, text: string) => {
    const row = message(page, text);
    // eslint-disable-next-line no-restricted-syntax -- a chat number other than 0 marks a message the server took; it is state, which a test id cannot carry
    await expect(row.and(page.locator('[data-chat-no]:not([data-chat-no="0"])'))).toBeVisible();
    return row;
};

const tidy = async (page: Page, room: string, row: Locator) => {
    if (room === 'You') await deleteMessage(page, row);
};

// eslint-disable-next-line no-restricted-syntax -- direct children only; getByRole('listitem') also finds the nested items
const items = (list: Locator) => list.locator(':scope > [role="listitem"]');

test.describe('lists', () => {
    test('renders a list typed as text', async ({ app, room }) => {
        const text = marker('typed list');
        await composer(app).click();
        await app.keyboard.insertText(`- ${text} one`);
        await app.keyboard.press('Shift+Enter');
        await app.keyboard.insertText(`- ${text} two`);
        await app.keyboard.press('Enter');

        const row = await sent(app, text);
        const list = row.getByRole('list');
        await expect(list).toHaveCount(1);
        await expect(items(list)).toHaveCount(2);
        await tidy(app, room, row);
    });

    test('composes a bulleted list', async ({ app, room }) => {
        const text = marker('bullets');
        await composer(app).click();
        await app.keyboard.type(`- ${text} one`);
        await app.keyboard.press('Shift+Enter');
        await app.keyboard.type('two');
        await expect(composer(app).getByRole('listitem')).toHaveCount(2);
        await app.keyboard.press('Enter');

        const row = await sent(app, text);
        await expect(items(row.getByRole('list'))).toHaveText([`•${text} one`, '•two']);
        await tidy(app, room, row);
    });

    test('composes a numbered list and leaves it', async ({ app, room }) => {
        const text = marker('numbers');
        await composer(app).click();
        await app.keyboard.type(`1. ${text} one`);
        await app.keyboard.press('Shift+Enter');
        await app.keyboard.type('two');
        await app.keyboard.press('Shift+Enter');
        await app.keyboard.press('Shift+Enter');
        await app.keyboard.type('after');
        await app.keyboard.press('Enter');

        const row = await sent(app, text);
        await expect(items(row.getByRole('list'))).toHaveText([`1.${text} one`, '2.two']);
        await expect(row.getByRole('paragraph')).toContainText(/two\s*after$/);
        await tidy(app, room, row);
    });

    test('nests a list item with Tab', async ({ app, room }) => {
        const text = marker('nested');
        await composer(app).click();
        await app.keyboard.type(`- ${text} one`);
        await app.keyboard.press('Shift+Enter');
        await app.keyboard.press('Tab');
        await app.keyboard.type('two');
        await expect(composer(app)).toBeFocused();
        await app.keyboard.press('Enter');

        const row = await sent(app, text);
        const [outer, inner] = [row.getByRole('list').first(), row.getByRole('list').nth(1)];
        await expect(items(outer)).toHaveCount(1);
        await expect(items(inner)).toHaveText(['•two']);
        await tidy(app, room, row);
    });

    test('lets Tab leave the composer outside a list', async ({ app }) => {
        await composer(app).click();
        await app.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        await app.keyboard.press('Tab');
        await expect(composer(app)).not.toBeFocused();
    });

    test('takes the list shortcut back with undo', async ({ app }) => {
        await composer(app).click();
        await app.keyboard.type('1. ');
        await expect(composer(app).getByRole('list')).toHaveCount(1);
        await app.keyboard.press('ControlOrMeta+z');
        await expect(composer(app).getByRole('list')).toHaveCount(0);
        await expect(composer(app)).toHaveText('1. ');
        await app.keyboard.press('ControlOrMeta+a');
        await app.keyboard.press('Backspace');
    });

    test('fits every format button in the thread panel', async ({ app, room }) => {
        const root = await sent(
            app,
            await (async () => {
                const text = marker('list thread');
                await composer(app).click();
                await app.keyboard.type(text);
                await app.keyboard.press('Enter');
                return text;
            })()
        );
        await pressMessageButton(app, root, 'Reply in thread');
        const thread = app.getByRole('complementary', { name: 'Thread' });
        const toolbar = thread.getByRole('toolbar');
        const panel = await thread.boundingBox();
        for (const button of await toolbar.getByRole('button').all()) {
            const box = await button.boundingBox();
            expect(box && panel && box.x >= panel.x && box.x + box.width <= panel.x + panel.width).toBe(true);
        }
        await thread.getByRole('button', { name: 'Close thread' }).click();
        await tidy(app, room, root);
    });
});
