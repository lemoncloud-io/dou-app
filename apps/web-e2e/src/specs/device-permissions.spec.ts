import type { Page } from '@playwright/test';

import type { DevicePermissionStatus } from '@chatic/bridge-messages';

import { GUEST_NICK } from '../fixtures/guest';
import { bringToForeground, composer, home, sendToBackground } from '../support/app';
import type { FakeShell } from '../support/fake-shell/fakeShell';
import { expect, test } from '../support/test';

type Permissions = Record<string, DevicePermissionStatus>;

const ALL_ON: Permissions = {
    NOTIFICATIONS: 'GRANTED',
    CAMERA: 'GRANTED',
    MICROPHONE: 'GRANTED',
    PHOTO_LIBRARY: 'GRANTED',
    CONTACTS: 'GRANTED',
};

const phoneWith = (shell: FakeShell, over: Permissions = {}): Permissions => {
    const phone = { ...ALL_ON, ...over };
    shell.handle('GetPermissionStatus', data => ({ permission: data.permission, status: phone[data.permission] }));
    shell.handle('OpenSettings', () => undefined as never);
    return phone;
};

const guide = (page: Page) => page.getByTestId('permission-guide');

const openPanel = async (page: Page): Promise<void> => {
    await page.goto('/');
    await page.getByText(GUEST_NICK).first().click();
    await expect(composer(page)).toBeVisible();
    await page.getByRole('button', { name: 'Open attachments' }).click();
};

const RETURNS_COUNT_ONCE_WITHIN_MS = 1_000;

const statusReads = (shell: FakeShell, permission: string): number =>
    shell.received('GetPermissionStatus').filter(({ data }) => data.permission === permission).length;

const openAppPermissions = async (page: Page): Promise<void> => {
    await page.getByRole('navigation').getByRole('button', { name: 'MY' }).click();
    await page.getByRole('button', { name: 'Settings' }).first().click();
    await page.getByTestId('settings-permissions').click();
    await expect(page.getByText('App permissions')).toBeVisible();
};

const comeBack = (shell: FakeShell): void => {
    sendToBackground(shell);
    bringToForeground(shell);
};

test('a camera that is off says so on its chip, guides to Settings, and stays put until it is on', async ({
    page,
    shell,
    evidence,
}) => {
    const phone = phoneWith(shell, { CAMERA: 'BLOCKED' });
    await openPanel(page);

    const chip = page.getByRole('button', { name: 'Camera, Off' });
    await expect(chip).toBeEnabled();
    await evidence.shot('the camera chip is dimmed, with an Off badge');
    await chip.click();

    await expect(
        page.getByRole('dialog', { name: 'Turn on the camera to take and send photos right away' })
    ).toBeVisible();
    await evidence.shot('the guide to Settings');
    await page.getByRole('button', { name: 'Open Settings' }).click();
    await expect.poll(() => shell.received('OpenSettings').length).toBe(1);

    const readsBefore = statusReads(shell, 'CAMERA');
    comeBack(shell);
    await expect.poll(() => statusReads(shell, 'CAMERA')).toBeGreaterThan(readsBefore);
    await expect(guide(page)).toHaveAttribute('data-phase', 'open');
    expect(shell.received('RequestPermission').filter(({ data }) => data.permission === 'CAMERA')).toHaveLength(0);

    await page.waitForTimeout(RETURNS_COUNT_ONCE_WITHIN_MS + 100);
    phone.CAMERA = 'GRANTED';
    comeBack(shell);
    await expect(page.getByRole('dialog', { name: 'The camera is on' })).toBeVisible();
    await evidence.shot('back with the camera on');
    await expect(guide(page)).toHaveCount(0);
    await expect.poll(() => shell.received('OpenCamera').length).toBe(1);
});

test('an app the phone restarted returns to the room and says the camera is on, once', async ({
    page,
    shell,
    evidence,
}) => {
    const phone = phoneWith(shell, { CAMERA: 'BLOCKED' });
    await openPanel(page);
    const room = new URL(page.url()).pathname;
    await page.getByRole('button', { name: 'Camera, Off' }).click();
    await page.getByRole('button', { name: 'Open Settings' }).click();
    await expect.poll(() => shell.received('OpenSettings').length).toBe(1);

    phone.CAMERA = 'GRANTED';
    await page.goto('/');

    await expect(page).toHaveURL(new RegExp(`${room}$`));
    await expect(page.getByText('The camera is on', { exact: true }).first()).toBeVisible();
    await expect(guide(page)).toHaveCount(0);
    expect(shell.received('OpenCamera')).toHaveLength(0);
    await evidence.shot('back in the room after the restart');

    await page.goto('/');
    await expect(home(page)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
});

test('a refusal is kept across a restart, and the next tap explains before asking again', async ({ page, shell }) => {
    phoneWith(shell, { CAMERA: 'DENIED' });
    shell.handle('RequestPermission', data => ({ permission: data.permission, status: 'DENIED' }));
    await openPanel(page);
    await page.getByRole('button', { name: 'Camera', exact: true }).click();
    await expect.poll(() => shell.received('RequestPermission').length).toBe(1);
    await expect(page.getByRole('button', { name: 'Camera, Off' })).toBeVisible();
    await expect(guide(page)).toHaveCount(0);

    await openPanel(page);
    await page.getByRole('button', { name: 'Camera, Off' }).click();

    await expect(guide(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Allow', exact: true })).toBeVisible();
    expect(shell.received('RequestPermission')).toHaveLength(1);
});

test('back closes the guide alone, and the room and its panel stay', async ({ page, shell }) => {
    phoneWith(shell, { MICROPHONE: 'BLOCKED', CAMERA: 'BLOCKED' });
    await openPanel(page);
    await page.getByRole('button', { name: 'Camera, Off' }).click();
    await expect(guide(page)).toBeVisible();

    shell.push('OnBackPressed', {});

    await expect(guide(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Camera, Off' })).toBeVisible();
    await expect(composer(page)).toBeVisible();
});

test('photos that are off leave a way to turn them on where the recent photos were', async ({
    page,
    shell,
    evidence,
}) => {
    phoneWith(shell, { PHOTO_LIBRARY: 'BLOCKED' });
    await openPanel(page);

    await expect(page.getByText('Photo access is off')).toBeVisible();
    await evidence.shot('photos off in the panel');
    await page.getByRole('button', { name: 'Turn on', exact: true }).click();

    await expect(guide(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Choose from files' })).toBeVisible();
    expect(shell.received('ListPhotos')).toHaveLength(0);
});

const libraryWith = (shell: FakeShell, access: 'granted' | 'limited'): void => {
    shell.handle('ListPhotoAlbums', () => ({ access, albums: [] }));
    shell.handle('ListPhotos', () => ({ access, items: [], hasMore: false, total: 0 }));
};

test('photos never asked for are offered where they would be, and allowing them reads the library', async ({
    page,
    shell,
    evidence,
}) => {
    const phone = phoneWith(shell, { PHOTO_LIBRARY: 'DENIED' });
    libraryWith(shell, 'granted');
    shell.handle('RequestPermission', data => {
        phone.PHOTO_LIBRARY = 'GRANTED';
        return { permission: data.permission, status: 'GRANTED' };
    });
    await openPanel(page);

    await expect(page.getByText('Pick recent photos right here')).toBeVisible();
    expect(shell.received('ListPhotos')).toHaveLength(0);
    expect(shell.received('RequestPermission').filter(({ data }) => data.permission === 'PHOTO_LIBRARY')).toHaveLength(
        0
    );
    await evidence.shot('photos never asked for');
    await page.getByTestId('attach-photos-card').getByRole('button', { name: 'Allow', exact: true }).click();

    await expect(page.getByText('No photos yet')).toBeVisible();
    await evidence.shot('an empty library');
    await page.getByRole('button', { name: 'Photos', exact: true }).click();
    await expect(page.getByTestId('attach-photos-card')).toHaveCount(2);
    await evidence.shot('an empty library in the grid');
});

test('chosen photos with none chosen offer to choose them', async ({ page, shell, evidence }) => {
    phoneWith(shell, { PHOTO_LIBRARY: 'LIMITED' });
    libraryWith(shell, 'limited');
    await openPanel(page);

    await expect(page.getByText('No photos chosen')).toBeVisible();
    await evidence.shot('none of the photos chosen');
    await page.getByRole('button', { name: 'Choose photos' }).click();
    await expect.poll(() => shell.received('ManagePhotoSelection').length).toBe(1);
});

test('chosen photos end with a tile that adds more, in the row and in the grid', async ({
    page,
    shell,
    evidence,
    shellPlatform,
}) => {
    const isAndroid = shellPlatform === 'android';
    phoneWith(shell, { PHOTO_LIBRARY: 'LIMITED' });
    const colors = ['#e07a5f', '#3d405b', '#81b29a', '#f2cc8f'];
    let shared = 3;
    await page.goto('/');
    const thumbs = await page.evaluate(
        fills =>
            fills.map(fill => {
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 64;
                const context = canvas.getContext('2d') as CanvasRenderingContext2D;
                context.fillStyle = fill;
                context.fillRect(0, 0, 64, 64);
                return canvas.toDataURL('image/png').split(',')[1];
            }),
        colors
    );
    shell.handle('ListPhotoAlbums', () => ({
        access: 'limited',
        albums: [{ id: 'all', title: 'Recents', count: shared, thumbBase64: thumbs[0] }],
    }));
    shell.handle('ListPhotos', () => ({
        access: 'limited',
        items: thumbs.slice(0, shared).map((thumbBase64, index) => ({
            id: `p${index}`,
            width: 64,
            height: 64,
            thumbBase64,
            mediaType: 'image' as const,
        })),
        hasMore: false,
        total: shared,
    }));
    shell.handle('ManagePhotoSelection', () => {
        shared = 4;
        return { access: 'limited' };
    });
    shell.handle('PickAttachments', () => ({ items: [], refused: [] }));
    await openPanel(page);

    await expect(page.getByRole('button', { name: 'Recent photo 3' })).toBeVisible();
    const add = page.getByRole('button', { name: 'Add photos', exact: true });
    await expect(add).toBeVisible();
    await evidence.shot('the add tile ends the recent row');
    await add.click();
    const grid = page.getByTestId('photo-grid');
    const change = page.getByRole('button', { name: 'Change visible photos', exact: true });
    if (isAndroid) {
        const request = await shell.waitFor('PickAttachments');
        expect(request.data).toMatchObject({ source: 'media' });
        expect(shell.received('ManagePhotoSelection')).toHaveLength(0);
        await expect(change).toHaveCount(0);

        await page.getByRole('button', { name: 'See all' }).click();
        await expect(grid.getByRole('button', { name: 'Add photos', exact: true })).toBeVisible();
        await evidence.shot('the grid adds photos and changes the visible ones apart');
        await change.click();
        await expect.poll(() => shell.received('ManagePhotoSelection').length).toBe(1);
        await expect(grid.getByRole('button', { name: 'Photo 4' })).toBeVisible();
        await page.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Recent photo 4' })).toBeVisible();
        await evidence.shot('a photo made visible from the grid shows up in the row');
        expect(shell.received('PickAttachments')).toHaveLength(1);
        return;
    }
    await expect.poll(() => shell.received('ManagePhotoSelection').length).toBe(1);
    await expect(page.getByRole('button', { name: 'Recent photo 4' })).toBeVisible();
    await evidence.shot('a photo added from the row shows up in it');

    await page.getByRole('button', { name: 'See all' }).click();
    await expect(change).toHaveCount(0);
    await expect(grid.getByRole('button', { name: 'Add photos', exact: true })).toBeVisible();
    await evidence.shot('the add tile follows the camera in the grid');
    await grid.getByRole('button', { name: 'Add photos', exact: true }).click();
    await expect.poll(() => shell.received('ManagePhotoSelection').length).toBe(2);
});

test('home explains notifications once before the phone asks', async ({ page, shell, evidence }) => {
    const phone = phoneWith(shell, { NOTIFICATIONS: 'DENIED' });
    shell.handle('RequestPermission', data => {
        phone[data.permission] = 'GRANTED';
        return { permission: data.permission, status: 'GRANTED' };
    });
    await page.goto('/');

    const reason = page.getByRole('dialog', { name: "We'll let you know when a message arrives" });
    await expect(reason).toBeVisible();
    await expect(reason.getByRole('button')).toHaveCount(1);
    await evidence.shot('the reason before the first question');
    expect(shell.received('RequestPermission')).toHaveLength(0);

    await reason.getByRole('button', { name: 'Continue' }).click();
    await expect(guide(page)).toHaveCount(0);
    expect(shell.received('RequestPermission').map(({ data }) => data.permission)).toEqual(['NOTIFICATIONS']);
    await expect(home(page)).toBeVisible();
});

test('notifications turned off in Settings read as off, not as a first time', async ({ page, shell, evidence }) => {
    const phone = phoneWith(shell);
    await page.goto('/');
    await expect(home(page)).toBeVisible();
    await expect.poll(() => statusReads(shell, 'NOTIFICATIONS')).toBeGreaterThan(0);

    phone.NOTIFICATIONS = 'DENIED';
    const readsBefore = statusReads(shell, 'NOTIFICATIONS');
    await page.goto('/');
    await expect(home(page)).toBeVisible();
    await expect.poll(() => statusReads(shell, 'NOTIFICATIONS')).toBeGreaterThan(readsBefore);
    await openAppPermissions(page);

    await expect(page.getByText('Off', { exact: true })).toHaveCount(1);
    await expect(guide(page)).toHaveCount(0);
    expect(shell.received('RequestPermission')).toHaveLength(0);
    await evidence.shot('notifications off after they were on');
});

test('the App permissions screen lists every state', async ({ page, shell, evidence }) => {
    phoneWith(shell, { CAMERA: 'BLOCKED', PHOTO_LIBRARY: 'LIMITED', CONTACTS: 'DENIED', MICROPHONE: 'UNAVAILABLE' });
    await page.goto('/');
    await openAppPermissions(page);

    for (const state of ['Allowed', 'Off', 'Limited', 'Not asked yet', 'Not available']) {
        await expect(page.getByText(state, { exact: true })).toBeVisible();
    }
    await evidence.shot('the five permissions');
});

test('an app that cannot say draws its chips as before and asks for no notifications by itself', async ({
    page,
    shell,
}) => {
    await openPanel(page);

    await expect(page.getByRole('button', { name: 'Camera', exact: true })).toBeVisible();
    await expect(guide(page)).toHaveCount(0);
    await expect(page.getByText('Off', { exact: true })).toHaveCount(0);
    expect(shell.received('RequestPermission')).toHaveLength(0);
});

test.describe('with reduced motion', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });

    test('the guide shows all of itself at once and still says the camera is on', async ({ page, shell, evidence }) => {
        const phone = phoneWith(shell, { CAMERA: 'BLOCKED' });
        await openPanel(page);
        await page.getByRole('button', { name: 'Camera, Off' }).click();

        await expect(guide(page)).toBeVisible();
        const moving = await guide(page).evaluate(
            root => root.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length
        );
        expect(moving).toBe(0);
        await evidence.shot('the guide with reduced motion');
        await page.getByRole('button', { name: 'Open Settings' }).click();
        phone.CAMERA = 'GRANTED';
        comeBack(shell);

        await expect(page.getByRole('dialog', { name: 'The camera is on' })).toBeVisible();
        await expect(guide(page)).toHaveCount(0);
    });
});
