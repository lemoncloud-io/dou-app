import type { Locator, Page } from '@playwright/test';

import { HttpStatusError, type FakeBackend } from '../fixtures/backend';
import { ownedCloudRow } from '../fixtures/cloud';
import { GUEST, registerDeviceAnswer } from '../fixtures/guest';
import { signedInMember } from '../fixtures/subscription';
import type { Chaos } from '../support/chaos';
import type { FakeShell } from '../support/fake-shell/fakeShell';
import { expect, test } from '../support/test';

type Lang = 'ko' | 'en';

const COPY = {
    ko: {
        switcher: '클라우드 전환',
        title: '클라우드',
        home: '기본',
        mine: '내 클라우드',
        joined: '초대받은 클라우드',
        create: '클라우드 만들기',
        deviceOnly: '로그인 없이 참여',
        pairedOnly: '이것만 연동됨',
        blocked: '연동할 수 없음',
        link: '연동',
        later: '나중에',
        about: (kind: string) => `${kind} 설명`,
        linked: '계정에 연동했어요',
        refused: '이 클라우드는 연동할 수 없어요. 이 휴대폰에서는 지금처럼 쓰면 돼요.',
        failed: '계정에 연동하지 못했어요. 잠시 뒤 다시 연동해 주세요.',
        unavailable: '지금은 이 클라우드를 연동할 수 없어요.',
        hiddenTwo: '계정에 연동한 클라우드 2곳은 로그인하면 다시 보입니다.',
        emptyJoined: '초대받은 클라우드 없음',
        signInTitle: (name: string) => `${name} 클라우드를 계정에 연동할까요?`,
        signInPhone: '휴대폰 번호로 로그인',
        signInGoogle: 'Google로 로그인',
        info: {
            owned: '내가 만든 클라우드입니다. 여기로 다른 사람을 초대할 수 있습니다.',
            joined: '초대받은 클라우드입니다. 어떤 기기든 로그인만 하면 바로 보입니다.',
            withoutLogin:
                '로그인하지 않고 초대받아서 이 휴대폰에서만 보입니다. 계정에 연동해 두면 다른 기기에서도 볼 수 있습니다.',
            cannotMove: '내 계정으로 이미 들어가 있는 곳이라 연동할 수 없습니다. 이 휴대폰에서는 지금처럼 쓰면 됩니다.',
            qrOpened: '휴대폰에서 이 클라우드만 연동했습니다. 다른 곳도 보려면 휴대폰으로 한 번 더 연결하면 됩니다.',
        },
    },
    en: {
        switcher: 'Switch Cloud',
        title: 'Clouds',
        home: 'Default',
        mine: 'My clouds',
        joined: 'Invited clouds',
        create: 'Create a cloud',
        deviceOnly: 'Joined without signing in',
        pairedOnly: 'Only this one is linked',
        blocked: "Can't link",
        link: 'Link',
        later: 'Later',
        about: (kind: string) => `About ${kind}`,
        linked: 'Linked to your account',
        refused: "This cloud can't be linked. You can keep using it on this phone as before.",
        failed: "We couldn't link it to your account. Try again in a moment.",
        unavailable: "This cloud can't be linked right now.",
        hiddenTwo: '2 clouds linked to an account show again when you sign in.',
        emptyJoined: 'You have no invited clouds',
        signInTitle: (name: string) => `Link ${name} to your account?`,
        signInPhone: 'Sign in with phone number',
        signInGoogle: 'Sign in with Google',
        info: {
            owned: 'A cloud you made. You can invite other people here.',
            joined: 'A cloud you were invited to. It shows up on any device once you sign in.',
            withoutLogin:
                'You were invited without signing in, so it only shows on this phone. Link it to your account to see it on other devices.',
            cannotMove:
                "Your account is already in this cloud, so it can't be linked. You can keep using it on this phone as before.",
            qrOpened: 'Your phone linked only this cloud. To see others, connect with your phone again.',
        },
    },
} as const;

const ACCOUNT_A = GUEST.uid;
const ACCOUNT_B = '900777';
const OWNED = { id: '1000050', name: 'Studio' };
const LINKED_1 = { id: '1000102', name: 'Bravo' };
const LINKED_2 = { id: '1000103', name: 'Charlie' };
const DEVICE_ONLY = { id: '1000104', name: 'Delta' };
const SERVER_ONLY = { id: '1000105', name: 'Echo' };
const PAIRED = { id: '1000106', name: 'Foxtrot' };
const DEVICE_SCOPE = { cid: 'global', uid: 'global' };
const REFUSED_KEY = 'chatic.home.refused-cloud-moves';
const LINK_GUEST = 'POST /users/0/link-guest';

type Linked = { state: 'account'; uid: string } | { state: 'other' };

const deviceRow = (cloud: { id: string; name: string }, linked?: Linked) => ({
    id: cloud.id,
    cid: cloud.id,
    name: cloud.name,
    ownerId: '900002',
    owner$: { id: '900002', name: 'Mina' },
    backend: `https://c${cloud.id}.e2e.test/api`,
    wss: `wss://c${cloud.id}-ws.e2e.test/cht`,
    cloudType: 'invited',
    acceptedBy: [GUEST.uid],
    ...(linked ? { linkedAccount: linked } : {}),
});

const linkedTo = (uid: string): Linked => ({ state: 'account', uid });

interface Relay {
    joined: { id: string; name: string }[];
    joinedReads: number;
    links: string[];
    answer: (target: string) => unknown;
}

const installRelay = (backend: FakeBackend, joined: { id: string; name: string }[], owned = true): Relay => {
    const relay: Relay = { joined: [...joined], joinedReads: 0, links: [], answer: () => undefined };
    backend.useHttp({
        'GET /clouds/0/list': request => {
            if (!new URL(request.url()).searchParams.has('joined')) {
                const list = owned ? [{ ...ownedCloudRow(), id: OWNED.id, name: OWNED.name }] : [];
                return { list, total: list.length };
            }
            relay.joinedReads += 1;
            const list = relay.joined.map(cloud => ({ ...cloud, status: 'active', isOwner: false }));
            return { list, total: list.length };
        },
        [LINK_GUEST]: request => {
            const target = String((request.postDataJSON() as { target?: string }).target);
            relay.links.push(target);
            const answer = relay.answer(target);
            if (answer instanceof HttpStatusError) throw answer;
            const cloud = [DEVICE_ONLY, LINKED_1, LINKED_2, SERVER_ONLY].find(c => c.id === target);
            if (cloud && !relay.joined.some(c => c.id === target)) relay.joined.push(cloud);
            return { id: 'e2e-member', cloudId: target };
        },
    });
    return relay;
};

const useLanguage = async (page: Page, lang: Lang) => {
    await page.addInitScript(value => localStorage.setItem('@chatic/config.ui.language', JSON.stringify(value)), lang);
};

const seedDevice = (shell: FakeShell, rows: ReturnType<typeof deviceRow>[]) =>
    shell.cache.seed('invitecloud', DEVICE_SCOPE, rows);

const deviceRecord = (shell: FakeShell, id: string) =>
    shell.cache.rows('invitecloud', DEVICE_SCOPE).find(row => (row as { id?: string }).id === id) as
        | (ReturnType<typeof deviceRow> & { linkedAccount?: Linked })
        | undefined;

const refusedRecord = (page: Page) =>
    page.evaluate(key => {
        const raw = localStorage.getItem(key);
        return raw
            ? (JSON.parse(raw) as { state: { refused: Record<string, Record<string, true>> } }).state.refused
            : null;
    }, REFUSED_KEY);

const closeLinkScreenWhenShown = async (page: Page, lang: Lang) => {
    const later = page.getByRole('button', { name: COPY[lang].later, exact: true });
    await page.addLocatorHandler(later, async () => {
        await later.click();
    });
};

const openList = async (page: Page, lang: Lang, { boot = true }: { boot?: boolean } = {}): Promise<Locator> => {
    if (boot) await page.goto('/');
    await page.getByRole('banner').getByRole('button', { name: COPY[lang].switcher, exact: true }).click();
    const sheet = page.getByRole('dialog', { name: COPY[lang].title });
    await expect(sheet).toBeVisible();
    return sheet;
};

const expectSections = async (sheet: Locator, lang: Lang) => {
    const copy = COPY[lang];
    await expect(sheet.getByText(copy.home, { exact: true })).toBeVisible();
    await expect(sheet.getByText(copy.mine, { exact: true })).toBeVisible();
    await expect(sheet.getByText(copy.joined, { exact: true }).first()).toBeVisible();
    await expect(sheet.getByRole('button', { name: new RegExp(copy.create) })).toBeVisible();
};

const row = (sheet: Locator, id: string) => sheet.getByTestId(`joined-cloud-${id}`);
const linkButton = (sheet: Locator, id: string) => sheet.getByTestId(`cloud-move-${id}`);

const expectDeviceOnlyRow = async (sheet: Locator, lang: Lang) => {
    const deviceOnly = row(sheet, DEVICE_ONLY.id);
    await expect(deviceOnly.getByText(DEVICE_ONLY.name)).toBeVisible();
    await expect(deviceOnly.getByTestId('cloud-kind-tag-withoutLogin')).toHaveText(COPY[lang].deviceOnly);
    await expect(linkButton(sheet, DEVICE_ONLY.id)).toHaveText(COPY[lang].link);
    await expect(linkButton(sheet, DEVICE_ONLY.id)).toBeEnabled();
};

const expectTooltip = async (page: Page, trigger: Locator, text: string) => {
    await trigger.click();
    await expect(page.getByTestId('cloud-kind-tooltip')).toHaveText(text);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('cloud-kind-tooltip')).toHaveCount(0);
};

const toast = (page: Page, text: string) => page.getByText(text, { exact: true });

const expectToastClearOf = (page: Page, target: Locator, text: string) =>
    expect
        .poll(async () => {
            const snackbar = await page.locator('li[data-state="open"]').filter({ hasText: text }).boundingBox();
            const box = await target.boundingBox();
            if (!snackbar || !box) return false;
            return snackbar.y >= 0 && (snackbar.y + snackbar.height <= box.y || box.y + box.height <= snackbar.y);
        })
        .toBe(true);

for (const lang of ['ko', 'en'] as const) {
    test.describe(`cloud list kinds [${lang}]`, () => {
        test.beforeEach(async ({ page }) => {
            await useLanguage(page, lang);
            await closeLinkScreenWhenShown(page, lang);
        });

        test(`S19-1 signed out: own device-only cloud stays with Link, linked clouds hide behind a count [${lang}]`, async ({
            page,
            shell,
            backend,
        }) => {
            const relay = installRelay(backend, [], false);
            seedDevice(shell, [
                deviceRow(LINKED_1, linkedTo(ACCOUNT_A)),
                deviceRow(LINKED_2, linkedTo(ACCOUNT_A)),
                deviceRow(SERVER_ONLY, { state: 'other' }),
                deviceRow(DEVICE_ONLY),
            ]);

            const sheet = await openList(page, lang);
            await expectSections(sheet, lang);
            await expectDeviceOnlyRow(sheet, lang);
            for (const hidden of [LINKED_1, LINKED_2, SERVER_ONLY]) await expect(row(sheet, hidden.id)).toHaveCount(0);
            await expect(sheet.getByTestId('cloud-list-hidden-moved')).toHaveText(COPY[lang].hiddenTwo);
            expect(relay.joinedReads).toBe(0);

            await linkButton(sheet, DEVICE_ONLY.id).click();
            await expect(page.getByText(COPY[lang].signInTitle(DEVICE_ONLY.name), { exact: true })).toBeVisible();
            await expect(page.getByRole('button', { name: COPY[lang].signInPhone })).toBeVisible();
            expect(relay.links).toEqual([]);
            expect(deviceRecord(shell, DEVICE_ONLY.id)?.linkedAccount).toBeUndefined();
        });

        test(`S19-2 signed in as A: A's clouds show as invited, the device-only cloud keeps Link [${lang}]`, async ({
            page,
            shell,
            backend,
        }) => {
            signedInMember(backend);
            const relay = installRelay(backend, [LINKED_1, LINKED_2]);
            seedDevice(shell, [
                deviceRow(LINKED_1, linkedTo(ACCOUNT_A)),
                deviceRow(LINKED_2, linkedTo(ACCOUNT_A)),
                deviceRow(DEVICE_ONLY),
            ]);

            const sheet = await openList(page, lang);
            await expectSections(sheet, lang);
            for (const shown of [LINKED_1, LINKED_2]) {
                await expect(row(sheet, shown.id).getByText(shown.name)).toBeVisible();
                await expect(row(sheet, shown.id).getByTestId(/cloud-kind-tag-/)).toHaveCount(0);
                await expect(linkButton(sheet, shown.id)).toHaveCount(0);
            }
            await expectDeviceOnlyRow(sheet, lang);
            await expect(sheet.getByTestId('cloud-list-hidden-moved')).toHaveCount(0);
            expect(relay.joinedReads).toBeGreaterThan(0);
        });

        test(`S19-3 another account B: A's clouds stay hidden without a count, the device-only cloud keeps Link [${lang}]`, async ({
            page,
            shell,
            backend,
        }) => {
            signedInMember(backend);
            installRelay(backend, [SERVER_ONLY], false);
            seedDevice(shell, [
                deviceRow(LINKED_1, linkedTo(ACCOUNT_B)),
                deviceRow(LINKED_2, linkedTo(ACCOUNT_B)),
                deviceRow(DEVICE_ONLY),
            ]);

            const sheet = await openList(page, lang);
            await expect(row(sheet, SERVER_ONLY.id).getByText(SERVER_ONLY.name)).toBeVisible();
            for (const hidden of [LINKED_1, LINKED_2]) await expect(row(sheet, hidden.id)).toHaveCount(0);
            await expect(sheet.getByTestId('cloud-list-hidden-moved')).toHaveCount(0);
            await expectDeviceOnlyRow(sheet, lang);
        });

        test(`S19-4 after logout the linked clouds hide; signing in as A from Link shows them again and links the tapped cloud once [${lang}]`, async ({
            page,
            shell,
            backend,
            shellPlatform,
        }) => {
            const relay = installRelay(backend, [LINKED_1, LINKED_2]);
            seedDevice(shell, [
                deviceRow(LINKED_1, linkedTo(ACCOUNT_A)),
                deviceRow(LINKED_2, linkedTo(ACCOUNT_A)),
                deviceRow(DEVICE_ONLY),
            ]);
            shell.handle('OAuthLogin', () => ({
                result: {
                    platform: shellPlatform,
                    provider: 'google',
                    idToken: 'e2e-google-id-token',
                    accessToken: 'e2e-google-access-token',
                },
            }));
            const verified: unknown[] = [];
            backend.useHttp({
                'POST /users/0/verify-native-token': request => {
                    verified.push(request.postDataJSON());
                    return { ...registerDeviceAnswer(backend.deviceId), userRole: 'user' };
                },
            });

            const sheet = await openList(page, lang);
            await expect(sheet.getByTestId('cloud-list-hidden-moved')).toHaveText(COPY[lang].hiddenTwo);
            for (const hidden of [LINKED_1, LINKED_2]) await expect(row(sheet, hidden.id)).toHaveCount(0);
            await expectDeviceOnlyRow(sheet, lang);

            await linkButton(sheet, DEVICE_ONLY.id).click();
            await page.getByRole('button', { name: COPY[lang].signInGoogle, exact: true }).click();
            await expect.poll(() => verified.length).toBe(1);

            await expect.poll(() => relay.links).toEqual([DEVICE_ONLY.id]);
            await expect.poll(() => deviceRecord(shell, DEVICE_ONLY.id)?.linkedAccount).toEqual(linkedTo(ACCOUNT_A));
            const after = page.getByRole('dialog', { name: COPY[lang].title });
            for (const shown of [LINKED_1, LINKED_2, DEVICE_ONLY]) {
                await expect(row(after, shown.id).getByText(shown.name)).toBeVisible();
                await expect(row(after, shown.id).getByTestId(/cloud-kind-tag-/)).toHaveCount(0);
            }
            await expect(after.getByTestId('cloud-list-hidden-moved')).toHaveCount(0);
            await expect(after.getByTestId(/^cloud-move-/)).toHaveCount(0);
            expect(relay.links).toEqual([DEVICE_ONLY.id]);
        });

        test(`K1 every kind on the signed-in list names itself once and explains itself in its tooltip [${lang}]`, async ({
            page,
            shell,
            backend,
        }) => {
            signedInMember(backend);
            installRelay(backend, [LINKED_1]);
            seedDevice(shell, [deviceRow(LINKED_1, linkedTo(ACCOUNT_A)), deviceRow(DEVICE_ONLY)]);

            const sheet = await openList(page, lang);
            await expectTooltip(page, sheet.getByTestId('cloud-kind-info-owned'), COPY[lang].info.owned);
            await expectTooltip(page, sheet.getByTestId('cloud-kind-info-joined'), COPY[lang].info.joined);
            const tag = sheet.getByRole('button', { name: COPY[lang].about(COPY[lang].deviceOnly), exact: true });
            await expectTooltip(page, tag, COPY[lang].info.withoutLogin);
        });

        test(`L1 Link while signed in as A sends one link, says so, and the cloud becomes A's [${lang}]`, async ({
            page,
            shell,
            backend,
        }) => {
            signedInMember(backend);
            const relay = installRelay(backend, []);
            seedDevice(shell, [deviceRow(DEVICE_ONLY)]);

            const sheet = await openList(page, lang);
            await linkButton(sheet, DEVICE_ONLY.id).click();

            await expect(toast(page, COPY[lang].linked)).toBeVisible();
            expect(relay.links).toEqual([DEVICE_ONLY.id]);
            await expect(row(sheet, DEVICE_ONLY.id).getByTestId(/cloud-kind-tag-/)).toHaveCount(0);
            await expect(linkButton(sheet, DEVICE_ONLY.id)).toHaveCount(0);
            await expect(row(sheet, DEVICE_ONLY.id).getByText(DEVICE_ONLY.name)).toBeVisible();
            await expect.poll(() => deviceRecord(shell, DEVICE_ONLY.id)?.linkedAccount).toEqual(linkedTo(ACCOUNT_A));
            await expect(sheet.getByText(COPY[lang].emptyJoined)).toHaveCount(0);
        });

        test(`L2 a 409 marks the cloud Can't link for A only, kept across a restart [${lang}]`, async ({
            page,
            shell,
            backend,
        }) => {
            signedInMember(backend);
            const relay = installRelay(backend, []);
            relay.answer = () =>
                new HttpStatusError(409, '409 CONFLICT - already a member of the cloud as another user');
            seedDevice(shell, [deviceRow(DEVICE_ONLY)]);

            let sheet = await openList(page, lang);
            await linkButton(sheet, DEVICE_ONLY.id).click();

            await expect(toast(page, COPY[lang].refused)).toBeVisible();
            expect(relay.links).toEqual([DEVICE_ONLY.id]);
            const blocked = row(sheet, DEVICE_ONLY.id).getByTestId('cloud-kind-tag-cannotMove');
            await expect(blocked).toHaveText(COPY[lang].blocked);
            await expect(linkButton(sheet, DEVICE_ONLY.id)).toHaveCount(0);
            await expectTooltip(page, blocked, COPY[lang].info.cannotMove);
            await expect.poll(() => refusedRecord(page)).toEqual({ [ACCOUNT_A]: { [DEVICE_ONLY.id]: true } });
            expect(deviceRecord(shell, DEVICE_ONLY.id)?.linkedAccount).toBeUndefined();

            await page.reload();
            sheet = await openList(page, lang, { boot: false });
            await expect(row(sheet, DEVICE_ONLY.id).getByTestId('cloud-kind-tag-cannotMove')).toBeVisible();
            await expect(linkButton(sheet, DEVICE_ONLY.id)).toHaveCount(0);
            expect(relay.links).toEqual([DEVICE_ONLY.id]);
        });

        test(`L2b a 409 for another account's link hides the cloud from this account [${lang}]`, async ({
            page,
            shell,
            backend,
        }) => {
            signedInMember(backend);
            const relay = installRelay(backend, []);
            relay.answer = () => new HttpStatusError(409, '409 CONFLICT - another account is already linked');
            seedDevice(shell, [deviceRow(DEVICE_ONLY)]);

            const sheet = await openList(page, lang);
            await linkButton(sheet, DEVICE_ONLY.id).click();

            await expect(toast(page, COPY[lang].refused)).toBeVisible();
            await expect.poll(() => deviceRecord(shell, DEVICE_ONLY.id)?.linkedAccount).toEqual({ state: 'other' });
            await expect(row(sheet, DEVICE_ONLY.id)).toHaveCount(0);
            expect(relay.links).toEqual([DEVICE_ONLY.id]);
        });

        test(`L3 a 404 says it can't be linked now and records nothing for the account [${lang}]`, async ({
            page,
            shell,
            backend,
        }) => {
            signedInMember(backend);
            const relay = installRelay(backend, []);
            relay.answer = () => new HttpStatusError(404, '404 NOT FOUND - cloud');
            seedDevice(shell, [deviceRow(DEVICE_ONLY)]);

            const sheet = await openList(page, lang);
            await linkButton(sheet, DEVICE_ONLY.id).click();

            await expect(toast(page, COPY[lang].unavailable)).toBeVisible();
            expect(relay.links).toEqual([DEVICE_ONLY.id]);
            expect(deviceRecord(shell, DEVICE_ONLY.id)?.linkedAccount).toBeUndefined();
            expect(await refusedRecord(page)).toBeNull();
            await expect(row(sheet, DEVICE_ONLY.id).getByTestId('cloud-kind-tag-cannotMove')).toHaveCount(0);
        });

        test(`L4 a 503 says it failed, leaves Link ready, and the retry links once [${lang}]`, async ({
            page,
            shell,
            backend,
        }) => {
            signedInMember(backend);
            const relay = installRelay(backend, []);
            relay.answer = () => new HttpStatusError(503, '503 SERVICE UNAVAILABLE');
            seedDevice(shell, [deviceRow(DEVICE_ONLY)]);

            const sheet = await openList(page, lang);
            await linkButton(sheet, DEVICE_ONLY.id).click();
            await expect(toast(page, COPY[lang].failed)).toBeVisible();
            await expectToastClearOf(page, linkButton(sheet, DEVICE_ONLY.id), COPY[lang].failed);
            await expect(linkButton(sheet, DEVICE_ONLY.id)).toHaveText(COPY[lang].link);
            await expect(linkButton(sheet, DEVICE_ONLY.id)).toBeEnabled();
            expect(deviceRecord(shell, DEVICE_ONLY.id)?.linkedAccount).toBeUndefined();

            relay.answer = () => undefined;
            await linkButton(sheet, DEVICE_ONLY.id).click();
            await expect(toast(page, COPY[lang].linked)).toBeVisible();
            expect(relay.links).toEqual([DEVICE_ONLY.id, DEVICE_ONLY.id]);
            await expect.poll(() => deviceRecord(shell, DEVICE_ONLY.id)?.linkedAccount).toEqual(linkedTo(ACCOUNT_A));
        });

        test(`F1 a new device signed in as A lists A's clouds as invited with nothing to link [${lang}]`, async ({
            page,
            backend,
        }) => {
            signedInMember(backend);
            const relay = installRelay(backend, [LINKED_1, LINKED_2]);

            const sheet = await openList(page, lang);
            await expectSections(sheet, lang);
            for (const shown of [LINKED_1, LINKED_2]) {
                await expect(row(sheet, shown.id).getByText(shown.name)).toBeVisible();
                await expect(row(sheet, shown.id).getByTestId(/cloud-kind-tag-/)).toHaveCount(0);
            }
            await expect(sheet.getByTestId(/^cloud-move-/)).toHaveCount(0);
            await expect(sheet.getByTestId('cloud-list-hidden-moved')).toHaveCount(0);
            expect(relay.links).toEqual([]);
        });
    });
}

test.describe('cloud list kinds under faults', () => {
    const setup = async (page: Page, shell: FakeShell, backend: FakeBackend) => {
        await useLanguage(page, 'ko');
        await closeLinkScreenWhenShown(page, 'ko');
        signedInMember(backend);
        const relay = installRelay(backend, []);
        seedDevice(shell, [deviceRow(DEVICE_ONLY)]);
        const sheet = await openList(page, 'ko');
        return { relay, sheet };
    };

    const expectLinkedOnce = async (page: Page, shell: FakeShell, sheet: Locator, relay: Relay, chaos: Chaos) => {
        await expect(toast(page, COPY.ko.linked)).toBeVisible();
        await expect(linkButton(sheet, DEVICE_ONLY.id)).toHaveCount(0);
        await expect.poll(() => deviceRecord(shell, DEVICE_ONLY.id)?.linkedAccount).toEqual(linkedTo(ACCOUNT_A));
        expect(relay.links).toEqual([DEVICE_ONLY.id]);
        chaos.recovered('the cloud is linked once and the button is gone');
    };

    test('C1 the socket drops while the link reply is held: one link, no stuck spinner', async ({
        page,
        shell,
        backend,
        chaos,
    }) => {
        const { relay, sheet } = await setup(page, shell, backend);
        let release = () => undefined as void;
        const held = new Promise<void>(resolve => (release = resolve));
        backend.gateHttp(LINK_GUEST, () => held);

        await linkButton(sheet, DEVICE_ONLY.id).click();
        await expect(linkButton(sheet, DEVICE_ONLY.id)).toBeDisabled();
        await chaos.dropSocket({ downFor: 1_500 });
        await linkButton(sheet, DEVICE_ONLY.id).click({ force: true });
        release();

        await expectLinkedOnce(page, shell, sheet, relay, chaos);
    });

    test('C2 a slow link reply keeps the button busy and a second tap sends nothing', async ({
        page,
        shell,
        backend,
        chaos,
    }) => {
        const { relay, sheet } = await setup(page, shell, backend);
        chaos.latency(2_500, { http: [/\/users\/0\/link-guest$/] });

        await linkButton(sheet, DEVICE_ONLY.id).click();
        await expect(linkButton(sheet, DEVICE_ONLY.id)).toBeDisabled();
        await linkButton(sheet, DEVICE_ONLY.id).click({ force: true });

        await expectLinkedOnce(page, shell, sheet, relay, chaos);
    });

    test('C3 offline: the link fails with a message, the button comes back, and it links once online', async ({
        page,
        shell,
        backend,
        chaos,
    }) => {
        const { relay, sheet } = await setup(page, shell, backend);
        await chaos.offline();

        await linkButton(sheet, DEVICE_ONLY.id).click();
        await expect(toast(page, COPY.ko.failed)).toBeVisible();
        await expect(linkButton(sheet, DEVICE_ONLY.id)).toBeEnabled();
        expect(relay.links).toEqual([]);

        await chaos.online();
        await linkButton(sheet, DEVICE_ONLY.id).click();
        await expectLinkedOnce(page, shell, sheet, relay, chaos);
    });

    test('C4 a link request that never answers ends in the failure message, and the retry links once', async ({
        page,
        shell,
        backend,
        chaos,
    }) => {
        const { relay, sheet } = await setup(page, shell, backend);
        chaos.failHttp(/\/users\/0\/link-guest$/, { hang: true, hangMs: 3_000, times: 1 });

        await linkButton(sheet, DEVICE_ONLY.id).click();
        await expect(linkButton(sheet, DEVICE_ONLY.id)).toBeDisabled();
        await expect(toast(page, COPY.ko.failed)).toBeVisible({ timeout: 15_000 });
        await expect(linkButton(sheet, DEVICE_ONLY.id)).toBeEnabled();

        await linkButton(sheet, DEVICE_ONLY.id).click();
        await expectLinkedOnce(page, shell, sheet, relay, chaos);
    });
});

test.describe('cloud list at web width', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    for (const lang of ['ko', 'en'] as const) {
        test(`W1 the signed-in list and Link work at web width [${lang}]`, async ({ page, shell, backend }) => {
            await useLanguage(page, lang);
            await closeLinkScreenWhenShown(page, lang);
            signedInMember(backend);
            const relay = installRelay(backend, [LINKED_1]);
            seedDevice(shell, [deviceRow(LINKED_1, linkedTo(ACCOUNT_A)), deviceRow(DEVICE_ONLY)]);

            const sheet = await openList(page, lang);
            await expectSections(sheet, lang);
            await expectDeviceOnlyRow(sheet, lang);
            const name = row(sheet, DEVICE_ONLY.id).getByText(DEVICE_ONLY.name);
            const button = await linkButton(sheet, DEVICE_ONLY.id).boundingBox();
            const nameBox = await name.boundingBox();
            expect(nameBox && button && nameBox.x + nameBox.width <= button.x).toBe(true);

            await linkButton(sheet, DEVICE_ONLY.id).click();
            await expect(toast(page, COPY[lang].linked)).toBeVisible();
            expect(relay.links).toEqual([DEVICE_ONLY.id]);
        });
    }
});

test.describe('a browser a phone opened by pairing', () => {
    test.use({ inApp: false, viewport: { width: 1280, height: 800 } });

    for (const lang of ['ko', 'en'] as const) {
        test(`Q1 the cloud the phone linked sits under Invited clouds as Only this one is linked, with no Link [${lang}]`, async ({
            page,
            backend,
        }) => {
            await useLanguage(page, lang);
            const relay = installRelay(backend, [], false);
            await page.addInitScript(
                ({ id, name }) => {
                    for (const store of [localStorage, sessionStorage]) {
                        store.setItem('chatic-paired-cloud-ids', JSON.stringify([id]));
                        store.setItem('chatic-paired-cloud-names', JSON.stringify({ [id]: name }));
                    }
                },
                { id: PAIRED.id, name: PAIRED.name }
            );

            const sheet = await openList(page, lang);
            const paired = sheet.getByTestId(`paired-cloud-${PAIRED.id}`);
            await expect(paired).toContainText(PAIRED.name);
            const tag = sheet.getByTestId('cloud-kind-tag-qrOpened');
            await expect(tag).toHaveText(COPY[lang].pairedOnly);
            await expectTooltip(page, tag, COPY[lang].info.qrOpened);
            await expect(sheet.getByTestId(/^cloud-move-/)).toHaveCount(0);
            expect(relay.links).toEqual([]);
        });
    }
});
