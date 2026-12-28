import type { Page } from '@playwright/test';

import { type FakeBackend, RawBody } from '../fixtures/backend';
import { solidPng } from '../fixtures/load';
import { signedInMember } from '../fixtures/subscription';
import { currentPath, myTab } from '../support/app';
import type { FakeShell } from '../support/fake-shell/fakeShell';
import { expect, test } from '../support/test';

const BUCKET = 'https://bucket.e2e.test';
const PICTURE = solidPng(320, 240, [214, 92, 60]);

const answerUploads = (backend: FakeBackend, { isPublic }: { isPublic: boolean }): { puts: string[] } => {
    const puts: string[] = [];
    let stored: Buffer = Buffer.alloc(0);
    backend.useSocket({
        'upload.start': () => ({
            list: [
                {
                    upload: { id: '7', status: 'pending', ...(isPublic ? { isPublic: true } : {}) },
                    transfer: {
                        kind: 'presigned-put',
                        method: 'PUT',
                        url: `${BUCKET}/7`,
                        headers: {},
                        maxBytes: 1_000_000,
                    },
                },
            ],
        }),
        'upload.complete': () => ({ list: [{ id: '7', status: 'stored' }] }),
        'upload.read': () => ({ id: '7', status: 'stored', isPublic: true, url: `${BUCKET}/7?signed=1` }),
        'user.update': data => data,
    });
    backend.useHttp({
        [`PUT ${BUCKET}/7`]: request => {
            puts.push(request.headers()['content-type'] ?? '');
            stored = request.postDataBuffer() ?? stored;
            return {};
        },
        [`GET ${BUCKET}/7`]: () => new RawBody(stored, 'image/jpeg'),
    });
    return { puts };
};

const openProfileEdit = async (page: Page, shell: FakeShell): Promise<void> => {
    await page.goto('/');
    await myTab(page).click();
    await expect(page.getByText('My account', { exact: true })).toBeVisible();
    shell.push('OnNavigate', { path: '/mypage/edit', replace: false });
    await expect.poll(() => currentPath(page)).toBe('/mypage/edit');
};

const pickPicture = (page: Page) =>
    page.getByTestId('photo-album-input').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PICTURE });

const save = (page: Page) => page.getByRole('button', { name: 'Done', exact: true }).click();

const nameField = (page: Page) => page.getByRole('textbox').first();

const lastUpdate = (backend: FakeBackend) => backend.sent('user.update').at(-1)?.data as Record<string, unknown>;

test.beforeEach(({ backend }) => signedInMember(backend));

test('a picked account photo is uploaded as a public image and saved by its id', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    const { puts } = answerUploads(backend, { isPublic: true });
    await openProfileEdit(page, shell);

    await pickPicture(page);
    await nameField(page).fill('Mina');
    // eslint-disable-next-line no-restricted-syntax -- tells the inline preview from an uploaded picture
    await expect(page.locator('img[src^="data:image/jpeg"]')).toBeVisible();
    expect(backend.sent('upload.start')).toHaveLength(0);
    await evidence.shot('Picked, not yet saved');
    await save(page);

    await expect.poll(() => backend.sent('user.update').length).toBe(1);
    expect(JSON.stringify(backend.sent('upload.start')[0]?.data)).toContain('"isPublic":true');
    expect(puts).toEqual(['image/jpeg']);
    expect(lastUpdate(backend)).toMatchObject({ name: 'Mina', uploadId: '7' });
    expect(lastUpdate(backend)).not.toHaveProperty('photo');

    // eslint-disable-next-line no-restricted-syntax -- tells the kept copy from an inline picture
    await expect(page.locator('img[src^="blob:"]').first()).toBeVisible();
    expect(backend.sent('upload.read')).toHaveLength(0);
    await evidence.shot('Saved, drawn from the kept copy');
});

test('changing only the name sends no image', async ({ page, shell, backend }) => {
    answerUploads(backend, { isPublic: true });
    await openProfileEdit(page, shell);

    await nameField(page).fill('Mina');
    await save(page);

    await expect.poll(() => backend.sent('user.update').length).toBe(1);
    expect(lastUpdate(backend)).not.toHaveProperty('photo');
    expect(lastUpdate(backend)).not.toHaveProperty('uploadId');
    expect(backend.sent('upload.start')).toHaveLength(0);
});

test('a server without public uploads gets the photo inline, and no file', async ({ page, shell, backend }) => {
    const { puts } = answerUploads(backend, { isPublic: false });
    await openProfileEdit(page, shell);

    await pickPicture(page);
    await nameField(page).fill('Mina');
    await save(page);

    await expect.poll(() => backend.sent('user.update').length).toBe(1);
    expect(String(lastUpdate(backend).photo)).toMatch(/^data:image\/jpeg;base64,/);
    expect(puts).toEqual([]);
});

test('a refused upload leaves the account alone and says so', async ({ page, shell, backend, evidence }) => {
    answerUploads(backend, { isPublic: true });
    backend.addSocketFault({ type: 'upload.complete', error: '500 e2e refused' });
    await openProfileEdit(page, shell);

    await pickPicture(page);
    await nameField(page).fill('Mina');
    await save(page);

    await expect(page.getByText("Couldn't save your profile. Please try again.").first()).toBeVisible();
    expect(backend.sent('user.update')).toHaveLength(0);
    expect(await currentPath(page)).toBe('/mypage/edit');
    await evidence.shot('Upload refused');
});

test('a photo that cannot be read says so, and only an oversize one names the limit', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    answerUploads(backend, { isPublic: true });
    await openProfileEdit(page, shell);
    const unreadable = page.getByText('That image could not be loaded. Please pick another.');
    const tooLarge = page.getByText('Image must be less than 10MB');
    const pick = (buffer: Buffer) =>
        page.getByTestId('photo-album-input').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer });

    await pick(Buffer.from('not a picture'));
    await expect(unreadable).toBeVisible();
    await expect(tooLarge).toHaveCount(0);
    await evidence.shot('Unreadable photo');

    await pick(Buffer.alloc(10 * 1024 * 1024 + 1));
    await expect(tooLarge).toBeVisible();
    await expect(unreadable).toHaveCount(0);
    await evidence.shot('Oversize photo');

    await pickPicture(page);
    await expect(tooLarge).toHaveCount(0);
    expect(backend.sent('upload.start')).toHaveLength(0);
});
