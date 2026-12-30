import type { Page } from '@playwright/test';

import { CLOUD, CLOUD_ROOM, CLOUD_USER, installCloud, ownCloud } from '../fixtures/cloud';
import { solidPng } from '../fixtures/load';
import { miniAppUploads } from '../fixtures/miniAppUploads';
import { dmRoom, roomsSocket } from '../fixtures/rooms';
import { roomRow } from '../support/app';
import { expect, test } from '../support/test';

interface MiniAppRow {
    id: string;
    name: string;
    url: string;
    state$: { use: 'on' | 'off' };
    status: 'active' | 'inactive';
    uid: string;
    uploadId?: string;
}

const LINK = 'https://lunch-picker.e2e.test/';

const grid = (page: Page) => page.getByRole('list', { name: 'All', exact: true });

const tile = (page: Page, name: string) => grid(page).getByRole('button', { name: new RegExp(`^${name}\\b`) });

test('a member registers a mini app in two steps and finds it first in the grid, marked as theirs', async ({
    page,
    backend,
    evidence,
}) => {
    const kept: MiniAppRow[] = [
        {
            id: 'm-shop',
            name: 'Team Shop',
            url: 'https://team-shop.e2e.test/',
            state$: { use: 'on' },
            status: 'active',
            uid: '2999999',
        },
    ];
    const uploads = miniAppUploads();
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    ownCloud(backend);
    installCloud(backend, { profileInPlace: true });
    backend.useSocketAt(CLOUD.wss, {
        'miniapp.list': () => ({ list: kept, total: kept.length, page: 0, limit: 10 }),
        'miniapp.create': data => {
            const { name, url, uploadId } = data as { name: string; url: string; uploadId: string };
            const row: MiniAppRow = {
                uploadId,
                id: `m-${kept.length + 1}`,
                name,
                url,
                state$: { use: 'on' },
                status: 'active',
                uid: CLOUD_USER.uid,
            };
            kept.push(row);
            return row;
        },
        ...uploads.socket,
    });
    backend.useHttp(uploads.http);

    await page.goto('/');
    await page.getByRole('banner').getByRole('button', { name: 'Switch Cloud', exact: true }).click();
    await page
        .getByRole('dialog', { name: 'Clouds' })
        .getByRole('button', { name: new RegExp(`^\\S ${CLOUD.name}\\b`) })
        .click();
    await expect(roomRow(page, CLOUD_ROOM.name)).toBeVisible();

    await page.getByRole('navigation').getByRole('button', { name: 'Mini apps' }).click();
    await expect(tile(page, 'Team Shop')).toBeVisible();
    await expect(grid(page).getByRole('button')).toHaveText([/Raise DoU\s*DoU$/, /DoU$/, /DoU$/, /Team Shop$/]);
    await evidence.shot('The grid: DoU pages first, then the cloud mini apps');

    await page.getByRole('button', { name: /^Register a mini app/ }).click();
    await expect(page.getByText('Step 1 of 2')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();

    await page.getByRole('textbox', { name: 'Mini app address (URL)' }).fill('http://lunch-picker.e2e.test/');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText("That address isn't valid. Enter one that starts with https://")).toBeVisible();
    await evidence.shot('Step 1: an address that is not https is refused under the field');

    await page.getByRole('textbox', { name: 'Mini app address (URL)' }).fill(LINK);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText('Step 2 of 2')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Register', exact: true })).toBeDisabled();
    await page.getByRole('textbox', { name: 'Mini app name' }).fill('Lunch Picker');
    await expect(page.getByRole('button', { name: 'Register', exact: true })).toBeEnabled();
    await evidence.shot('Step 2: a name is enough, and the rest says it is optional');

    await page
        .getByTestId('thumbnail-album-input')
        .setInputFiles({ name: 'icon.png', mimeType: 'image/png', buffer: solidPng(900, 600, [226, 110, 60]) });
    await expect(page.getByRole('dialog', { name: 'Crop thumbnail' })).toBeVisible();
    await evidence.shot('A picked thumbnail is cropped to a square');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Crop thumbnail' })).toBeHidden();
    await page
        .getByTestId('cover-album-input')
        .setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: solidPng(1200, 900, [52, 120, 200]) });
    await expect(page.getByRole('dialog', { name: 'Crop cover image' })).toBeVisible();
    await evidence.shot('A picked cover is cropped to 16:9');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Crop cover image' })).toBeHidden();
    await evidence.shot('Both images are in their boxes');

    const summary = page.getByRole('textbox', { name: 'Short description' });
    await summary.fill('A summary that is far too long!');
    await expect(page.getByText('Use 30 characters or fewer')).toBeVisible();
    await summary.fill('Pick a lunch place together');
    await page.getByRole('textbox', { name: 'Full description' }).fill('Everyone votes.\nThe most votes wins.');
    await page.getByRole('radio', { name: 'Public' }).scrollIntoViewIfNeeded();
    await evidence.shot('The descriptions and who can see it, public at first');
    expect(uploads.puts).toEqual([]);
    await page.getByRole('button', { name: 'Register', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Lunch Picker' })).toBeVisible();
    await evidence.shot('Registering ends on the details of the new mini app');
    await page.getByRole('button', { name: 'Back', exact: true }).click();

    await expect(tile(page, 'Lunch Picker')).toBeVisible();
    await expect(grid(page).getByRole('button')).toHaveText([
        /DoU$/,
        /DoU$/,
        /DoU$/,
        /Lunch Picker\s*Mine$/,
        /Team Shop$/,
    ]);
    // eslint-disable-next-line no-restricted-syntax -- the thumbnail is decorative, so it has no role or name
    await expect(tile(page, 'Lunch Picker').locator('img')).toBeVisible();
    await evidence.shot('Back on the tab: the new mini app is first, with its thumbnail and marked Mine');

    expect(backend.sentAt(CLOUD.wss, 'miniapp.create').map(frame => frame.data)).toEqual([
        {
            name: 'Lunch Picker',
            url: LINK,
            uploadId: 'up-1',
            coverUploadId: 'up-2',
            summary: 'Pick a lunch place together',
            desc: 'Everyone votes.\nThe most votes wins.',
            state$: { use: 'on' },
        },
    ]);
    expect(uploads.puts).toEqual(['image/jpeg', 'image/jpeg']);
});
