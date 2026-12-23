import { applyStoredFontChoice } from './fontChoice';

let stored: unknown;
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({ settings: { get: () => stored } })
);

const rootFont = () => document.documentElement.dataset.font;

describe('applyStoredFontChoice', () => {
    it.each([
        ['nothing stored', undefined, 'dou'],
        ['the device font', 'system', 'system'],
        ['a value this build does not know', 'serif', 'dou'],
    ])('marks the root for %s', (_case, value, expected) => {
        stored = value;
        applyStoredFontChoice();

        expect(rootFont()).toBe(expected);
    });
});
