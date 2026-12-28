import type { Page } from '@playwright/test';

import { CLOUD, CLOUD_PLACE, CLOUD_ROOM, installCloud, ownCloud, SECOND_PLACE } from '../fixtures/cloud';
import { GUEST } from '../fixtures/guest';
import { dmRoom, MINA, roomsSocket } from '../fixtures/rooms';
import { currentPath, goBack, historyIndex } from '../support/app';
import { expect, test } from '../support/test';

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

test.beforeEach(({ backend }) => {
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    ownCloud(backend);
});

test('a group room is made in four steps, and its description is saved on the room just made', async ({
    page,
    backend,
    evidence,
}) => {
    installCloud(backend, { profileInPlace: true });
    const created = { ...CLOUD_ROOM, id: 'e2e-new-group', name: 'Weekend Hike', stereo: 'private' };
    backend.useSocketAt(CLOUD.wss, {
        'channel.create': () => created,
        'channel.update': data => ({ ...created, ...(data as object) }),
        'channel.get': data => ((data as { id?: string } | null)?.id === created.id ? created : CLOUD_ROOM),
    });
    await page.goto('/');
    await enterCloud(page);

    await page.getByRole('button', { name: 'Create Chat', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Create Group' }).click();
    const dialog = page.getByRole('dialog');
    const next = dialog.getByRole('button', { name: 'Next' });
    await expect(dialog.getByRole('heading', { level: 1, name: 'Name your group room' })).toBeVisible();
    await expect(next).toBeDisabled();
    await dialog.getByRole('textbox').fill(created.name);
    await evidence.shot('step one asks for the room name');
    await next.click();

    await expect(dialog.getByRole('heading', { level: 1, name: 'Add a photo and a description' })).toBeVisible();
    await dialog.getByRole('textbox').fill('Trail plans and photos.');
    await evidence.shot('step two takes an optional photo and description');
    await dialog.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(dialog.getByRole('textbox')).toHaveValue(created.name);
    await next.click();
    await expect(dialog.getByRole('textbox')).toHaveValue('Trail plans and photos.');
    await next.click();

    await expect(dialog.getByRole('heading', { level: 1, name: 'Invite friends to the room' })).toBeVisible();
    await evidence.shot('step three offers friends to invite');
    await dialog.getByRole('button', { name: 'Create group room' }).click();

    await expect(dialog.getByRole('heading', { level: 1, name: `${created.name} is ready` })).toBeVisible();
    await evidence.shot('the last step says the room is ready');
    const requests = backend.sentAt(CLOUD.wss, 'channel.create');
    expect(requests).toHaveLength(1);
    expect(requests[0].data).toEqual({ stereo: 'private', name: created.name });
    const updates = backend.sentAt(CLOUD.wss, 'channel.update');
    expect(updates).toHaveLength(1);
    expect(updates[0].data).toEqual({ channelId: created.id, desc: 'Trail plans and photos.' });

    await dialog.getByRole('button', { name: 'Start chatting' }).click();
    await expect(page).toHaveURL(new RegExp(`/channels/${created.id}/room$`));
});

test('a camera that is off is explained over the create dialog, which stays as it was', async ({
    page,
    backend,
    shell,
    evidence,
}) => {
    installCloud(backend, { profileInPlace: true });
    shell.handle('GetPermissionStatus', data => ({
        permission: data.permission,
        status: data.permission === 'CAMERA' ? 'BLOCKED' : 'GRANTED',
    }));
    shell.handle('OpenSettings', () => undefined as never);
    await page.goto('/');
    await enterCloud(page);
    await page.getByRole('button', { name: 'Create Chat', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Create Group' }).click();
    await page.getByRole('dialog').getByRole('textbox').fill('Weekend Hike');
    await page.getByRole('dialog').getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Room Photo' }).click();
    await page.getByRole('button', { name: 'Take a photo' }).click();

    const guide = page.getByTestId('permission-guide');
    await expect(guide).toBeVisible();
    await evidence.shot('the camera guide over the create dialog');
    await guide.getByRole('button', { name: 'Open Settings' }).click();
    await expect.poll(() => shell.received('OpenSettings').length).toBe(1);

    shell.push('OnBackPressed', {});
    await expect(guide).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Add a photo and a description' })).toBeVisible();
    expect(shell.received('RequestPermission').filter(({ data }) => data.permission === 'CAMERA')).toHaveLength(0);
});

test('a place is made, then its profile, and the flow ends on a first-room offer', async ({
    page,
    backend,
    evidence,
}) => {
    const cloud = installCloud(backend, { profileInPlace: true });
    const made = { id: '10009', name: 'Book Club' };
    let places: { id: string; name: string }[] = [CLOUD_PLACE];
    backend.useSocketAt(CLOUD.wss, {
        'user.my-site': () => ({
            list: places.map(place => ({ ...place, isOwner: place.id === made.id, createdAt: GUEST.createdAt })),
            total: places.length,
        }),
        'place.create': data => {
            places = [CLOUD_PLACE, made];
            return {
                ...made,
                ...(data as object),
                ownerId: GUEST.uid,
                isOwner: true,
                createdAt: GUEST.createdAt,
                updatedAt: GUEST.createdAt,
            };
        },
        'place.get': data => {
            const id = (data as { id?: string } | null)?.id;
            const place = id === made.id ? made : CLOUD_PLACE;
            return { ...place, ownerId: MINA.uid, createdAt: GUEST.createdAt, updatedAt: GUEST.createdAt };
        },
    });
    await page.goto('/');
    await enterCloud(page);

    await page.getByRole('button', { name: 'Add Place', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { level: 1, name: 'Name your place' })).toBeVisible();
    await dialog.getByRole('textbox').fill(made.name);
    await evidence.shot('step one asks for the place name');
    await dialog.getByRole('button', { name: 'Next' }).click();

    await dialog.getByRole('textbox', { name: 'Place description · optional' }).fill('One book a month.');
    await evidence.shot('step two takes an optional photo and description');
    await dialog.getByRole('button', { name: 'Create place' }).click();

    await expect(dialog.getByRole('heading', { level: 1, name: `Create your profile for ${made.name}` })).toBeVisible();
    const requests = backend.sentAt(CLOUD.wss, 'place.create');
    expect(requests).toHaveLength(1);
    expect(requests[0].data).toMatchObject({ name: made.name, desc: 'One book a month.' });
    expect(cloud.switches).toContain(made.id);
    await dialog.getByRole('textbox').fill('Kim');
    await evidence.shot('step three asks for the profile used in the new place');
    await dialog.getByRole('button', { name: 'Create profile' }).click();

    await expect(dialog.getByRole('heading', { level: 1, name: `${made.name} is ready` })).toBeVisible();
    expect(cloud.profileWrites.map(write => write.site)).toEqual([made.id]);
    await evidence.shot('the last step offers the first group room');
    await dialog.getByRole('button', { name: 'Maybe later' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the account profile edit screen keeps done off until the name changes', async ({ page, shell, evidence }) => {
    await page.goto('/');
    shell.push('OnNavigate', { path: '/mypage/edit', replace: false });

    const done = page.getByRole('button', { name: 'Done', exact: true });
    await expect(done).toBeDisabled();
    await evidence.shot('profile edit opens with done off in the top bar');
    await page.getByRole('textbox').first().fill('Kim Minji');
    await expect(done).toBeEnabled();
    await evidence.shot('a changed name turns done on');

    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await evidence.shot('leaving with a change asks first');
});

test('a back gesture on a changed edit screen asks first, and goes back one screen on leave', async ({
    page,
    shell,
    shellPlatform,
    evidence,
}) => {
    await page.goto('/');
    shell.push('OnNavigate', { path: '/mypage', replace: false });
    await expect.poll(() => currentPath(page)).toBe('/mypage');
    shell.push('OnNavigate', { path: '/mypage/edit', replace: false });
    const name = page.getByRole('textbox').first();
    const guard = page.getByRole('alertdialog');

    await expect(name).toBeVisible();
    await goBack(page, shell, shellPlatform);
    await expect.poll(() => currentPath(page)).toBe('/mypage');
    await expect(guard).toHaveCount(0);

    shell.push('OnNavigate', { path: '/mypage/edit', replace: false });
    await name.fill('Kim Minji');
    await goBack(page, shell, shellPlatform);
    await expect(guard).toBeVisible();
    await evidence.shot('the back gesture asks before dropping a change');
    await guard.getByRole('button').first().click();
    await expect(guard).toHaveCount(0);
    await expect(name).toHaveValue('Kim Minji');
    expect(await currentPath(page)).toBe('/mypage/edit');

    if (shellPlatform === 'android') {
        await goBack(page, shell, shellPlatform);
        await expect(guard).toBeVisible();
        await goBack(page, shell, shellPlatform);
        await expect(guard).toHaveCount(0);
        await expect(name).toHaveValue('Kim Minji');
    }

    await goBack(page, shell, shellPlatform);
    await guard.getByRole('button').last().click();
    await expect.poll(() => currentPath(page)).toBe('/mypage');
    await expect(guard).toHaveCount(0);
});

test('a notification into another place leaves a changed edit screen without asking', async ({
    page,
    shell,
    shellPlatform,
    backend,
    evidence,
}) => {
    installCloud(backend, { profileInPlace: true, secondPlace: true });
    await page.goto('/');
    await enterCloud(page);
    const settings = (placeId: string) => `/place/${placeId}/settings`;
    shell.push('OnNavigate', { path: settings(CLOUD_PLACE.id), replace: false });
    await expect.poll(() => currentPath(page)).toBe(settings(CLOUD_PLACE.id));
    const depthOfSettings = await historyIndex(page);
    shell.push('OnNavigate', { path: `${settings(CLOUD_PLACE.id)}/profile/edit`, replace: false });

    const name = page.getByRole('textbox').first();
    const guard = page.getByRole('alertdialog');
    await name.fill('Kim Minji');
    await goBack(page, shell, shellPlatform);
    await expect(guard).toBeVisible();
    await guard.getByRole('button').first().click();
    await expect(guard).toHaveCount(0);

    shell.push('OnNavigate', { path: settings(SECOND_PLACE.id), replace: false });
    await expect.poll(() => currentPath(page)).toBe(settings(SECOND_PLACE.id));
    await expect(page.getByRole('heading', { name: 'Place Settings' })).toBeVisible();
    await expect(name).toHaveCount(0);
    await expect(guard).toHaveCount(0);
    expect(await currentPath(page)).toBe(settings(SECOND_PLACE.id));
    expect(await historyIndex(page)).toBe(depthOfSettings);
    await evidence.shot('the other place opened, and nothing was asked');
});
