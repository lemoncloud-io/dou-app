import { chatGapKey } from './chatGap';
import type { ChatGap } from './chatGap';

describe('chatGapKey', () => {
    it('names a gap by the two rows around it, so the same gap keeps its status across renders', () => {
        const gap: ChatGap = { olderNo: 12, newerNo: 40, missing: 27 };

        expect(chatGapKey({ olderNo: 12, newerNo: 40 })).toBe('12-40');
        expect(chatGapKey(gap)).toBe(chatGapKey({ olderNo: 12, newerNo: 40 }));
        expect(chatGapKey({ olderNo: 12, newerNo: 41 })).not.toBe(chatGapKey(gap));
    });
});
