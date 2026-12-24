import { isTurnedOff, stepAfter, stepBefore, type AnswerStep, type PermissionStep } from './permissionDecision';

describe('stepBefore', () => {
    it.each<[Parameters<typeof stepBefore>[0], boolean, PermissionStep]>([
        ['GRANTED', false, 'run'],
        ['LIMITED', false, 'run'],
        ['GRANTED', true, 'run'],
        ['UNAVAILABLE', false, 'unavailable'],
        ['DENIED', false, 'prompt'],
        ['DENIED', true, 'askAgain'],
        ['BLOCKED', false, 'settings'],
        ['BLOCKED', true, 'settings'],
        [null, false, 'unknown'],
        [null, true, 'unknown'],
    ])('answers %s with a refusal on record %s by %s', (status, refused, step) => {
        expect(stepBefore(status, refused)).toBe(step);
    });
});

describe('stepAfter', () => {
    it.each<[Parameters<typeof stepAfter>[0], boolean, AnswerStep]>([
        ['GRANTED', true, 'run'],
        ['GRANTED', false, 'run'],
        ['DENIED', false, 'justRefused'],
        ['BLOCKED', true, 'justRefused'],
        ['BLOCKED', false, 'settings'],
        [null, false, 'unknown'],
    ])('follows the answer %s (asks once %s) with %s', (answer, asksOnce, step) => {
        expect(stepAfter(answer, asksOnce)).toBe(step);
    });
});

describe('isTurnedOff', () => {
    it('reads a refusal on record as off, and a permission never asked for as not off', () => {
        expect(isTurnedOff('BLOCKED', false)).toBe(true);
        expect(isTurnedOff('DENIED', true)).toBe(true);
        expect(isTurnedOff('DENIED', false)).toBe(false);
        expect(isTurnedOff('GRANTED', true)).toBe(false);
        expect(isTurnedOff(null, true)).toBe(false);
        expect(isTurnedOff(undefined, true)).toBe(false);
    });
});
