import { isBlankMiniAppQuery, matchesMiniAppName } from './matchMiniAppName';

describe('matchesMiniAppName', () => {
    it.each([
        ['두유 투표', '투표'],
        ['두유 투표', '두유투'],
        ['Lunch Picker', 'lunch p'],
        ['Lunch Picker', ' PICK '],
        ['투표'.normalize('NFD'), '투표'],
    ])('finds %s by %s', (name, query) => {
        expect(matchesMiniAppName(name, query)).toBe(true);
    });

    it('does not find a name that lacks the keyword', () => {
        expect(matchesMiniAppName('두유 투표', '꽃집')).toBe(false);
    });
});

describe('isBlankMiniAppQuery', () => {
    it('takes spaces alone as no keyword', () => {
        expect(isBlankMiniAppQuery('  ')).toBe(true);
        expect(isBlankMiniAppQuery(' a ')).toBe(false);
    });
});
