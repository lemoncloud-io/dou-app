import { isSharePath, searchOfPath } from './sharePath';

describe('isSharePath', () => {
    it.each(['/share', '/share/', '/share?id=a', '/share#x'])('is the share page: %s', path => {
        expect(isSharePath(path)).toBe(true);
    });

    it.each(['/', '/shared', '/channels/share', '/share-x'])('is not the share page: %s', path => {
        expect(isSharePath(path)).toBe(false);
    });
});

describe('searchOfPath', () => {
    it('keeps the query and drops the hash', () => {
        expect(searchOfPath('/share?id=a&to=b#top')).toBe('?id=a&to=b');
        expect(searchOfPath('/share')).toBe('');
    });
});
