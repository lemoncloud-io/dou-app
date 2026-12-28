import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss, { type Declaration } from 'postcss';
import tailwindcss, { type Config } from 'tailwindcss';
import { describe, expect, it } from 'vitest';

import appConfig from '../tailwind.config.js';

const styles = readFileSync(join(__dirname, 'styles.css'), 'utf8');

const pressedTransform = async (): Promise<string> => {
    const config = { ...(appConfig as Config), content: [{ raw: '<button class="tactile"></button>' }] };
    const { root } = await postcss([tailwindcss(config)]).process(styles, { from: undefined });
    let transform = '';
    root.walkRules('.tactile:active', rule => {
        rule.walkDecls('transform', (decl: Declaration) => {
            transform = decl.value;
        });
    });
    return transform;
};

describe('tactile press', () => {
    it('keeps the translate of a button centred with it, so the press does not slide it off the pointer', async () => {
        const transform = await pressedTransform();
        expect(transform).toContain('translate(var(--tw-translate-x), var(--tw-translate-y))');
        expect(transform).toContain('scaleX(var(--tw-scale-x))');
    });
});
