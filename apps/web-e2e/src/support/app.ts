import type { Locator, Page } from '@playwright/test';

import type { FakeShell, ShellPlatform } from './fake-shell/fakeShell';

export const historyIndex = (page: Page): Promise<number | null> =>
    page.evaluate(() => (window.history.state as { idx?: number } | null)?.idx ?? null);

export const currentPath = (page: Page): Promise<string> =>
    page.evaluate(() => `${window.location.pathname}${window.location.search}`);

export const pressBack = (shell: FakeShell): void => shell.push('OnBackPressed', {});

export const goBack = async (page: Page, shell: FakeShell, platform: ShellPlatform): Promise<void> => {
    if (platform === 'android') pressBack(shell);
    else await page.goBack();
};

export const composer = (page: Page) => page.getByRole('textbox', { name: 'Enter a message' });

export const sendToBackground = (shell: FakeShell): void =>
    shell.push('OnBackgroundStatusChanged', { status: 'background', isBackground: true, isForeground: false });

export const bringToForeground = (shell: FakeShell): void =>
    shell.push('OnBackgroundStatusChanged', { status: 'active', isBackground: false, isForeground: true });

export const myTab = (page: Page) => page.getByRole('navigation').getByRole('button', { name: 'MY' });

export const roomRow = (page: Page, title: string) =>
    page.getByRole('button', { name: new RegExp(`^(MY )?${title}(\\s|$)`) });

export const messageInRoom = (page: Page, text: string, options?: { exact?: boolean }) =>
    page.getByTestId('channel-room').getByText(text, options);

export const home = (page: Page) => page.getByRole('tab', { name: /^(All|Chats)\b/ });

export const swipe = async (target: Locator, deltaX: number, durationMs = 60, steps = 6): Promise<void> => {
    await target.evaluate(
        async (element, gesture) => {
            const box = element.getBoundingClientRect();
            const startX = box.left + box.width / 2;
            const y = box.top + box.height / 2;
            const fire = (type: string, x: number, lifted = false) => {
                const event = new Event(type, { bubbles: true, cancelable: true });
                const point = { identifier: 7, clientX: x, clientY: y, target: element };
                Object.defineProperty(event, 'touches', { value: lifted ? [] : [point] });
                Object.defineProperty(event, 'changedTouches', { value: [point] });
                element.dispatchEvent(event);
            };
            fire('touchstart', startX);
            for (let step = 1; step <= gesture.steps; step += 1) {
                const until = performance.now() + gesture.durationMs / gesture.steps;
                let spins = 0;
                while (performance.now() < until) spins += 1;
                fire('touchmove', startX + (gesture.deltaX * step) / gesture.steps);
            }
            fire('touchend', startX + gesture.deltaX, true);
        },
        { deltaX, durationMs, steps }
    );
};

export const turnOffMessageBackfill = (page: Page): Promise<unknown> =>
    page.addInitScript(() => sessionStorage.setItem('@chatic/config.sync.backfill.chat.enabled', 'false'));
