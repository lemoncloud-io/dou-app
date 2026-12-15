import { pickReactionPops } from './useReactionPop';

describe('pickReactionPops', () => {
    it('pops nothing on the first draw', () => {
        expect(pickReactionPops(null, [{ emoji: '👍', count: 2 }]).size).toBe(0);
    });

    it('pops a new chip and a raised count, and leaves a lowered or unchanged count still', () => {
        const before = new Map([
            ['👍', 2],
            ['🎉', 3],
            ['👀', 1],
        ]);
        const pops = pickReactionPops(before, [
            { emoji: '👍', count: 3 },
            { emoji: '🎉', count: 2 },
            { emoji: '👀', count: 1 },
            { emoji: '❤️', count: 1 },
        ]);
        expect([...pops]).toEqual([
            ['👍', 'raised'],
            ['❤️', 'added'],
        ]);
    });
});
