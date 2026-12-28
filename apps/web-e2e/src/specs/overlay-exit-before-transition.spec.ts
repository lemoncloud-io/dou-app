import type { Page } from '@playwright/test';

import { CLOUD, CLOUD_ROOM, installCloud, ownCloud } from '../fixtures/cloud';
import { dmRoom, roomsSocket } from '../fixtures/rooms';
import { expect, test } from '../support/test';

interface Capture {
    from: string;
    overlays: string[];
}

const recordCaptures = (page: Page) =>
    page.addInitScript(() => {
        const captures: Capture[] = [];
        Object.assign(window, { __captures: captures });
        const start = document.startViewTransition?.bind(document);
        if (!start) return;
        document.startViewTransition = ((update?: ViewTransitionUpdateCallback) => {
            captures.push({
                from: location.pathname,
                overlays: Array.from(
                    document.querySelectorAll('[role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"]')
                ).map(element => `${element.getAttribute('role')}:${element.getAttribute('data-state')}`),
            });
            return start(update);
        }) as typeof document.startViewTransition;
    });

const captures = (page: Page): Promise<Capture[]> =>
    page.evaluate(() => (window as unknown as { __captures: Capture[] }).__captures);

const lastCapture = async (page: Page): Promise<{ from: string; open: string[] } | undefined> => {
    const last = (await captures(page)).at(-1);
    return last && { from: last.from, open: last.overlays.filter(overlay => !overlay.endsWith(':closed')) };
};

const switcher = (page: Page) => page.getByRole('banner').getByRole('button', { name: 'Switch Cloud', exact: true });

const enterCloud = async (page: Page) => {
    await switcher(page).click();
    await page
        .getByRole('dialog', { name: 'Clouds' })
        .getByRole('button', { name: new RegExp(`^\\S ${CLOUD.name}\\b`) })
        .click();
    await expect(switcher(page)).toContainText(CLOUD.name);
    await expect(page.getByRole('dialog')).toHaveCount(0);
};

const pathOf = (page: Page): string => new URL(page.url()).pathname;

const goBackHome = async (page: Page) => {
    const from = pathOf(page);
    await page.getByRole('button', { name: 'Back', exact: true }).first().click();
    await expect.poll(() => pathOf(page)).toBe('/');
    expect(await lastCapture(page)).toEqual({ from, open: [] });
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
};

test.beforeEach(async ({ page, backend }) => {
    test.skip(
        !(await page.evaluate(() => 'startViewTransition' in document)),
        'this engine has no view transitions to capture'
    );
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    await recordCaptures(page);
});

test('a profile menu item that changes screens lets the menu leave before the old screen is captured', async ({
    page,
}) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Profile', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Place Settings' }).click();

    await expect(page).toHaveURL(/\/place\/[^/]+\/settings$/);
    expect(await lastCapture(page)).toEqual({ from: '/', open: [] });

    await goBackHome(page);
});

test('a row in the clouds sheet closes the sheet before the next screen, and back finds it closed', async ({
    page,
}) => {
    await page.goto('/');
    await switcher(page).click();
    await page
        .getByRole('dialog', { name: 'Clouds' })
        .getByRole('button', { name: /Add a cloud with another device/ })
        .click();

    await expect(page).toHaveURL(/\/mypage\/login\/pair$/);
    expect(await lastCapture(page)).toEqual({ from: '/', open: [] });

    await goBackHome(page);
});

test('the create menu in a cloud lets the menu leave before a 1:1 chat slides in', async ({ page, backend }) => {
    ownCloud(backend);
    installCloud(backend, { profileInPlace: true });
    await page.goto('/');
    await enterCloud(page);

    await page.getByRole('button', { name: 'Create Chat', exact: true }).click();
    await page.getByRole('menuitem', { name: '1:1 Chat' }).click();

    await expect(page).toHaveURL(/\/channels\/start-dm$/);
    expect(await lastCapture(page)).toEqual({ from: '/', open: [] });
});

test('creating a group room closes the full-screen dialog before the room slides in', async ({ page, backend }) => {
    ownCloud(backend);
    installCloud(backend, { profileInPlace: true });
    const created = { ...CLOUD_ROOM, id: 'e2e-new-group', name: 'Weekend Hike', stereo: 'private' };
    backend.useSocketAt(CLOUD.wss, {
        'channel.create': () => created,
        'channel.get': data => ((data as { id?: string } | null)?.id === created.id ? created : CLOUD_ROOM),
    });
    await page.goto('/');
    await enterCloud(page);

    await page.getByRole('button', { name: 'Create Chat', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Create Group' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox').fill(created.name);
    await dialog.getByRole('button', { name: 'Next' }).click();
    await dialog.getByRole('button', { name: 'Next' }).click();
    await dialog.getByRole('button', { name: 'Create group room' }).click();
    await dialog.getByRole('button', { name: 'Start chatting' }).click();

    await expect(page).toHaveURL(new RegExp(`/channels/${created.id}/room$`));
    expect(await lastCapture(page)).toEqual({ from: '/', open: [] });

    await goBackHome(page);
});
