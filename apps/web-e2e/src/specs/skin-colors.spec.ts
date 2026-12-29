import type { Page } from '@playwright/test';

import { CLOUD, ownCloud } from '../fixtures/cloud';
import { GUEST } from '../fixtures/guest';
import { DM_CHANNEL, DM_FIRST_MESSAGE, dmRoom, MINA, roomsSocket } from '../fixtures/rooms';
import { installSubscriptions } from '../fixtures/subscription';
import { currentPath, home, messageInRoom, roomRow } from '../support/app';
import { fixedColors, handSkin, skinTokens } from '../support/skinProbe';
import { expect, test } from '../support/test';

test.describe.configure({ timeout: 120_000 });

const PLACE = GUEST.sid;
const SCREENS: Record<string, string[]> = {
    'chat and place screens': [
        '/',
        `/channels/${DM_CHANNEL.id}/room`,
        `/channels/${DM_CHANNEL.id}/settings`,
        `/channels/${DM_CHANNEL.id}/files`,
        `/channels/${DM_CHANNEL.id}/invite`,
        `/place/${PLACE}`,
        `/place/${PLACE}/settings`,
        `/place/${PLACE}/settings/detail`,
        `/place/${PLACE}/settings/profile`,
        `/place/${PLACE}/settings/profile/edit`,
        `/place/${PLACE}/settings/channels`,
        `/place/${PLACE}/settings/members`,
        '/invite/contact',
        '/search',
        '/notifications',
    ],
    'account and settings screens': [
        '/mypage',
        '/mypage/account',
        '/mypage/account/sign-ins',
        '/mypage/edit',
        '/mypage/login',
        '/mypage/login/email',
        '/mypage/devices',
        '/mypage/keys',
        '/mypage/settings',
        '/mypage/settings/notifications',
        '/mypage/settings/lab',
        '/mypage/feedback',
        '/account/signup',
        '/account/reset-password',
        '/onboarding/setup',
        '/help',
    ],
    'cloud, subscription and mini app screens': [
        '/mypage/cloud-manage',
        `/mypage/cloud-manage/${CLOUD.id}`,
        '/subscription',
        '/subscription/detail',
        '/subscription/guide',
        '/subscription/plans',
        '/miniapps',
    ],
};

const KEPT = [
    { why: 'the thumb of a switch', on: /./, at: /<span size-5 rounded-full bg-white shadow-sm/ },
    { why: 'the logo and button of another company', on: /^\/mypage/, at: /(login|sign-in-row)-(google|apple)/ },
    { why: 'a cloud told apart by its colour', on: /./, at: /rounded-full .*text-white bg-\[#/ },
    { why: 'shading over the token fill of the cloud picture', on: /^\/subscription\/guide$/, at: /^my-cloud-shade</ },
    { why: 'a mini app told apart by its colour', on: /^\/miniapps/, at: /bg-\[#\w+\] text-\[#\w+\]/ },
];

const settled = async (page: Page): Promise<void> => {
    let last = '';
    let same = 0;
    await expect
        .poll(
            async () => {
                const now = await page.evaluate(
                    () => `${document.querySelectorAll('*').length}:${document.body.innerText.length}`
                );
                same = now === last ? same + 1 : 0;
                last = now;
                return same;
            },
            { timeout: 15_000, intervals: [150] }
        )
        .toBeGreaterThanOrEqual(3);
};

for (const [group, paths] of Object.entries(SCREENS)) {
    test(`every colour on the ${group} follows the theme in light and dark`, async ({
        page,
        shell,
        backend,
        shellPlatform,
        evidence,
    }) => {
        backend.useSocket(roomsSocket(backend, [dmRoom()]));
        ownCloud(backend);
        installSubscriptions(backend, shellPlatform).active = true;
        await page.goto('/');
        await expect(home(page)).toBeVisible();

        const names = await skinTokens(page);
        const report: string[] = [];
        for (const path of paths) {
            if (path !== '/') shell.push('OnNavigate', { path, replace: false });
            await settled(page);
            const at = await currentPath(page);
            expect(at, 'the screen opened').toBe(path);
            for (const mode of ['light', 'dark'] as const) {
                await page.evaluate(next => {
                    document.documentElement.classList.remove('light', 'dark');
                    document.documentElement.classList.add(next);
                }, mode);
                const { checked, fixed } = await fixedColors(page, names);
                expect(checked, `${path} drew something`).toBeGreaterThan(0);
                for (const color of fixed) {
                    if (KEPT.some(kept => kept.on.test(at) && kept.at.test(color.element))) continue;
                    report.push(`${path} [${mode}] ${color.part} ${color.value} ${color.element}`);
                }
            }
        }
        await evidence.shot(`the last of the ${group}`);
        expect(report).toEqual([]);
    });
}

test('a skin from the shell repaints the room and rounds it, and both return when it is taken off', async ({
    page,
    backend,
    evidence,
}) => {
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    await page.goto('/');
    await roomRow(page, MINA.nick).click();
    await expect(messageInRoom(page, DM_FIRST_MESSAGE)).toBeVisible();
    const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const before = await ground();
    const bubble = () =>
        messageInRoom(page, DM_FIRST_MESSAGE).evaluate(node => {
            const drawn = node.closest('[class*="rounded-"]');
            return drawn ? getComputedStyle(drawn).borderBottomRightRadius : '';
        });
    const corner = await bubble();
    expect(corner).toMatch(/^[1-9]\d*px$/);

    await handSkin(page, {
        format: 'dou-skin',
        version: 1,
        name: 'rose',
        radius: 20,
        light: { background: '0 100% 90%' },
    });
    await expect.poll(ground).toBe('rgb(255, 204, 204)');
    await expect.poll(bubble).toBe(`${parseInt(corner, 10) + 8}px`);
    await evidence.shot('the room in the light colours and the corners of a skin');

    await handSkin(page, null);
    await expect.poll(ground).toBe(before);
    await expect.poll(bubble).toBe(corner);
});
