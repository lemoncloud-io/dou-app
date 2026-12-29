import { expect, type Page } from '@playwright/test';

export interface FixedColor {
    element: string;
    part: string;
    value: string;
}

export const handSkin = (page: Page, skin: unknown): Promise<void> =>
    page.evaluate(value => {
        Object.assign(window, { CHATIC_APP_SKIN: value });
        window.dispatchEvent(new Event('dou:skin'));
    }, skin);

export const skinTokens = async (page: Page): Promise<string[]> => {
    const read = () =>
        page.evaluate(() => {
            const rule = (document.getElementById('dou-skin') as HTMLStyleElement | null)?.sheet?.cssRules[0];
            return rule instanceof CSSStyleRule ? Array.from(rule.style).filter(name => name.startsWith('--')) : [];
        });
    await handSkin(page, { format: 'dou-skin', version: 1, name: 'probe', light: { brand: '0 0% 0%' } });
    await expect.poll(async () => (await read()).length).toBeGreaterThan(0);
    const names = await read();
    await handSkin(page, null);
    return names;
};

export const fixedColors = (page: Page, names: string[]): Promise<{ checked: number; fixed: FixedColor[] }> =>
    page.evaluate(names => {
        const still = document.createElement('style');
        const paint = document.createElement('style');
        still.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}';
        document.head.append(still, paint);

        const elements = Array.from(document.body.querySelectorAll('*')).filter(element => {
            const box = element.getBoundingClientRect();
            return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden';
        });
        const clear = /^(?:none|transparent|rgba\(\d+, \d+, \d+, 0\)|)$/;
        const read = () =>
            elements.map(element => {
                const style = getComputedStyle(element);
                const parts: Record<string, string> = { background: style.backgroundColor };
                if (/rgb|hsl/.test(style.backgroundImage)) parts['gradient'] = style.backgroundImage;
                const hasText = Array.from(element.childNodes).some(
                    node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()
                );
                if (hasText) parts['text'] = style.color;
                for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
                    if (parseFloat(style[`border${side}Width`]) > 0) {
                        parts[`border${side}`] = style[`border${side}Color`];
                    }
                }
                if (element instanceof SVGGeometryElement && !element.closest('mask, clipPath, defs')) {
                    parts['fill'] = style.fill;
                    parts['stroke'] = style.stroke;
                }
                return parts;
            });
        const withPalette = (color: string) => {
            paint.textContent = `:root:root{${names.map(name => `${name}:${color}!important;`).join('')}}`;
            return read();
        };
        const first = withPalette('300 80% 40%');
        const second = withPalette('120 80% 60%');
        still.remove();
        paint.remove();

        let checked = 0;
        const fixed: { element: string; part: string; value: string }[] = [];
        elements.forEach((element, index) => {
            for (const [part, value] of Object.entries(first[index])) {
                if (clear.test(value)) continue;
                checked += 1;
                if (second[index][part] !== value) continue;
                const label = element.closest('[data-testid]')?.getAttribute('data-testid');
                const classes = (element.getAttribute('class') ?? '').slice(0, 160);
                fixed.push({ element: `${label ?? ''}<${element.tagName.toLowerCase()} ${classes}>`, part, value });
            }
        });
        return { checked, fixed };
    }, names);
