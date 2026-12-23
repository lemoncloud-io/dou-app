import { expect, test } from '../support/test';

const ROWS = Array.from({ length: 3 }, (_, id) => ({ id, state: 'closed' }));

test('the debug log screen lays out the JSON text the app sends for data and error', async ({
    page,
    shell,
    evidence,
}) => {
    shell.handle('FetchLogUploadQueue', () => ({
        logs: [
            {
                id: 'log-1',
                level: 'error',
                tag: 'socket.reconnect_failed',
                message: 'reconnect gave up',
                timestamp: 1_700_000_000_000,
                source: 'native',
                data: JSON.stringify({ rows: ROWS }),
                error: JSON.stringify({ name: 'Error', message: 'socket hang up' }),
            },
        ],
        size: 1,
    }));
    await page.addInitScript(() => sessionStorage.setItem('chatic-debug-mode', 'true'));
    await page.goto('/');
    await page.getByRole('button', { name: 'Open debug panel' }).click();
    await page.getByRole('button', { name: /Log buffer/ }).click();
    await page.getByRole('button', { name: /reconnect gave up/ }).click();

    const laidOut = (value: unknown) => page.getByText(JSON.stringify(value, null, 2), { exact: true });
    await expect(laidOut({ rows: ROWS })).toHaveCSS('white-space', 'pre-wrap');
    const data = await laidOut({ rows: ROWS }).innerText();
    expect(data).toBe(JSON.stringify({ rows: ROWS }, null, 2));
    const error = await laidOut({ name: 'Error', message: 'socket hang up' }).innerText();
    expect(error).toBe(JSON.stringify({ name: 'Error', message: 'socket hang up' }, null, 2));
    await page.getByRole('button', { name: 'expand' }).click();
    await laidOut({ name: 'Error', message: 'socket hang up' }).scrollIntoViewIfNeeded();
    await evidence.shot('The data and error of an app log are laid out over several lines');
});
