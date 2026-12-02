import { quietWarnings } from './quietWarnings';

describe('quiet warnings', () => {
    const fake = () => {
        const seen: unknown[][] = [];
        const target = {
            emitWarning: ((...args: unknown[]) => {
                seen.push(args);
            }) as typeof process.emitWarning,
        };
        quietWarnings(target);
        return { target, seen };
    };

    it('drops the punycode deprecation in every call shape', () => {
        const { target, seen } = fake();
        target.emitWarning('The `punycode` module is deprecated.', 'DeprecationWarning', 'DEP0040');
        target.emitWarning('The `punycode` module is deprecated.', { type: 'DeprecationWarning', code: 'DEP0040' });
        expect(seen).toEqual([]);
    });

    it('keeps every other warning', () => {
        const { target, seen } = fake();
        target.emitWarning('something else', 'DeprecationWarning', 'DEP0005');
        target.emitWarning('plain');
        expect(seen).toEqual([['something else', 'DeprecationWarning', 'DEP0005'], ['plain']]);
    });
});
