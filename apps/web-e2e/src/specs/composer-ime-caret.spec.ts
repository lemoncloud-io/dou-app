import type { Page } from '@playwright/test';

import { DM_FIRST_MESSAGE, dmRoom, MINA, roomsSocket } from '../fixtures/rooms';
import { composer } from '../support/app';
import { expect, test } from '../support/test';

const caretToTextEnd = (page: Page): Promise<number> =>
    page.evaluate(() => {
        const caret = getSelection()?.getRangeAt(0);
        if (!caret) throw new Error('the composer has no caret');
        const text = document.createRange();
        text.selectNodeContents(caret.startContainer);
        return text.getBoundingClientRect().right - caret.getBoundingClientRect().right;
    });

test('the caret stays after the Korean syllable that is still being composed', async ({
    page,
    backend,
    browserName,
    evidence,
}) => {
    test.skip(browserName !== 'chromium', 'only Chromium can be told to compose, through its DevTools protocol');
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    await page.goto('/');
    await page.getByText(MINA.nick).first().click();
    await expect(page.getByText(DM_FIRST_MESSAGE)).toBeVisible();
    await composer(page).click();

    const devtools = await page.context().newCDPSession(page);
    for (const syllable of ['ㅇ', '아', '안']) {
        await devtools.send('Input.imeSetComposition', { text: syllable, selectionStart: 1, selectionEnd: 1 });
        await expect(composer(page)).toContainText(syllable);
        await page.evaluate(text => document.fonts.load("16px 'DoU Pretendard'", text), syllable);
        expect(await caretToTextEnd(page)).toBeLessThan(1);
    }
    await evidence.shot('a syllable being composed, the caret after it');
});
