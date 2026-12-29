import { readFileSync } from 'fs';
import { join, resolve } from 'path';

import { cn } from '@chatic/design-system-primitives';

const TOKENS = resolve(__dirname, '../../../../../../libs/design-system/tokens/mobile/src');
const { fontSize, radius, boxShadow } = jest.requireActual<{
    fontSize: Record<string, [string, Record<string, string>]>;
    radius: Record<string, string>;
    boxShadow: Record<string, string>;
}>(join(TOKENS, 'tailwind.cjs'));
const CSS = ['scale.css', 'light.css'].map(file => readFileSync(join(TOKENS, file), 'utf8')).join('\n');
const declared = (name: string): string | undefined => CSS.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1];
const variables = (value: string): string[] => Array.from(value.matchAll(/var\((--[\w-]+)\)/g), match => match[1]);

const STEPS = Object.keys(fontSize);

describe('the mobile scale', () => {
    it('has nine text sizes', () => {
        const sizes = Object.entries(fontSize)
            .filter(([name]) => name !== 'overline')
            .map(([, [size]]) => parseFloat(declared(variables(size)[0]) ?? '') * 16);
        expect(sizes).toEqual([11, 12, 13, 14, 15, 16, 18, 20, 24]);
    });

    it('reads only variables the stylesheet declares', () => {
        const values = [
            ...Object.values(fontSize).map(([size]) => size),
            ...Object.values(radius),
            ...Object.values(boxShadow),
            ...Object.keys(boxShadow).map(name => declared(`--shadow-${name}`) ?? ''),
        ];
        const names = values.map(variables);
        expect(names.filter(found => found.length === 0)).toEqual([]);
        expect(names.flat().filter(name => declared(name) === undefined)).toEqual([]);
    });

    it.each(STEPS)('text-%s is a size to cn, not a colour', step => {
        expect(cn(`text-${step}`, 'text-foreground')).toBe(`text-${step} text-foreground`);
        expect(cn('text-[99px]', `text-${step}`)).toBe(`text-${step}`);
    });

    it.each(Object.keys(radius))('rounded-%s replaces another radius in cn', step => {
        expect(cn('rounded-[99px]', `rounded-${step}`)).toBe(`rounded-${step}`);
        expect(cn('rounded-tl-[99px]', `rounded-tl-${step}`)).toBe(`rounded-tl-${step}`);
    });

    it.each(Object.keys(boxShadow))('shadow-%s replaces another shadow in cn', step => {
        expect(cn('shadow-md', `shadow-${step}`)).toBe(`shadow-${step}`);
    });
});
