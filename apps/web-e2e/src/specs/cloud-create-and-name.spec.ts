import type { Page } from '@playwright/test';

import type { FakeBackend } from '../fixtures/backend';
import { ownedCloudRow } from '../fixtures/cloud';
import { GUEST } from '../fixtures/guest';
import { dmRoom, roomsSocket } from '../fixtures/rooms';
import { planRow, signedInMember } from '../fixtures/subscription';
import type { FakeShell } from '../support/fake-shell/fakeShell';
import { expect, test } from '../support/test';

const NEW_CLOUD = { id: '1000777', name: 'cloud-1000777' } as const;

interface Relay {
    clouds: Record<string, unknown>[];
    makes: unknown[];
    renames: unknown[];
    keepsNames: boolean;
}

const installRelay = (backend: FakeBackend): Relay => {
    const relay: Relay = { clouds: [ownedCloudRow()], makes: [], renames: [], keepsNames: true };
    signedInMember(backend);
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    backend.useHttp({
        'GET /products/plans': () => ({
            list: [
                { ...planRow('apple'), name: 'Pro 3 (ko)', nameEn: 'Pro 3', maxClouds: 3 },
                { ...planRow('google'), name: 'Pro 3 (ko)', nameEn: 'Pro 3', maxClouds: 3 },
            ],
            total: 2,
            page: 0,
            limit: -1,
        }),
        'GET /memberships/0/mine': () => ({
            id: `MS${GUEST.uid}`,
            createdAt: GUEST.createdAt,
            updatedAt: GUEST.createdAt,
            deletedAt: 0,
            $: { sid: GUEST.sid, uid: GUEST.uid },
            userId: GUEST.uid,
            status: 'active',
            isValid: true,
            productId: planRow('apple').id,
            platform: 'apple',
            validFrom: GUEST.createdAt,
            validUntil: 4_102_444_800_000,
            renewedAt: GUEST.createdAt,
            autoRenewing: true,
            trialUsed: true,
            cloudIds: [],
            cloudNo: 0,
        }),
        'GET /clouds/0/list': () => ({
            sort: '',
            limit: 2000,
            page: 0,
            list: relay.clouds,
            total: relay.clouds.length,
        }),
        'POST /clouds/0/make': request => {
            relay.makes.push(request.postDataJSON());
            const row = { ...ownedCloudRow(), ...NEW_CLOUD, email: undefined, status: 'reserved' };
            relay.clouds = [...relay.clouds, row];
            return row;
        },
    });
    backend.useSocket({
        'cloud.update': data => {
            const { id, name } = data as { id: string; name: string };
            relay.renames.push(data);
            if (relay.keepsNames) relay.clouds = relay.clouds.map(row => (row.id === id ? { ...row, name } : row));
            return relay.clouds.find(row => row.id === id);
        },
    });
    return relay;
};

const openCloudManagement = async (page: Page, shell: FakeShell) => {
    await page.goto('/');
    shell.push('OnNavigate', { path: '/mypage/cloud-manage', replace: false });
    await page.getByRole('button', { name: /Add a cloud/ }).click();
};

const activate = (relay: Relay) => {
    relay.clouds = relay.clouds.map(row => (row.id === NEW_CLOUD.id ? { ...row, status: 'active' } : row));
};

test('a cloud is made on a confirm step, waits until it is ready, and then takes a name the relay keeps', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    const relay = installRelay(backend);
    await openCloudManagement(page, shell);

    const flow = page.getByRole('dialog', { name: 'Add Account' });
    await expect(flow.getByRole('heading', { name: 'Create a cloud?' })).toBeVisible();
    await expect(flow.getByText('Pro 3', { exact: true })).toBeVisible();
    await expect(flow.getByText('1 → 2 (up to 3)')).toBeVisible();
    expect(relay.makes).toHaveLength(0);
    await evidence.shot('The confirm step states the plan, the count change and the setup time');

    await flow.getByRole('button', { name: 'Create cloud', exact: true }).click();
    await expect(flow.getByRole('heading', { name: /Getting your cloud/ })).toBeVisible();
    expect(relay.makes).toHaveLength(1);
    expect(relay.makes[0]).not.toHaveProperty('name');
    await evidence.shot('The cloud is being set up, and the flow says it continues with the app closed');

    activate(relay);
    await expect(flow.getByRole('heading', { name: /is ready/ })).toBeVisible({ timeout: 15_000 });
    await evidence.shot('The cloud turned active, so the flow offers a name');

    await flow.getByRole('button', { name: 'Name it', exact: true }).click();
    await flow.getByRole('textbox').fill('Lemon Studio');
    await evidence.shot('The name step');
    await flow.getByRole('button', { name: 'Save', exact: true }).click();

    await expect(flow.getByRole('heading', { name: /Lemon Studio/ })).toBeVisible();
    expect(relay.renames).toEqual([{ id: NEW_CLOUD.id, name: 'Lemon Studio' }]);
    await expect(flow.getByRole('button', { name: 'Create first place', exact: true })).toBeEnabled();
    await evidence.shot('The saved name, with the first place on offer');

    await flow.getByRole('button', { name: 'Maybe later', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.reload();
    shell.push('OnNavigate', { path: '/mypage/cloud-manage', replace: false });
    await expect(page.getByText('Lemon Studio')).toBeVisible();
});

test('a relay that drops the rename leaves the name step up with a failure, and the list keeps the old name', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    const relay = installRelay(backend);
    relay.keepsNames = false;
    await openCloudManagement(page, shell);

    const flow = page.getByRole('dialog', { name: 'Add Account' });
    await flow.getByRole('button', { name: 'Create cloud', exact: true }).click();
    await expect(flow.getByRole('heading', { name: /Getting your cloud/ })).toBeVisible();
    activate(relay);
    await flow.getByRole('button', { name: 'Name it', exact: true }).click({ timeout: 15_000 });
    await flow.getByRole('textbox').fill('Lemon Studio');
    await flow.getByRole('button', { name: 'Save', exact: true }).click();

    await expect(flow.getByText("Couldn't save the name. Please try again.")).toBeVisible();
    await expect(flow.getByRole('textbox')).toHaveValue('Lemon Studio');
    await evidence.shot('The relay answered with the old name, so the step reports a failure');

    await page.reload();
    shell.push('OnNavigate', { path: '/mypage/cloud-manage', replace: false });
    await expect(page.getByText(NEW_CLOUD.name)).toBeVisible();
    await expect(page.getByText('Lemon Studio')).toHaveCount(0);
});
