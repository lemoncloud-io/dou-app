import { keywordRanges } from './searchKeywordMarks';

const row = (html: string) => {
    const element = document.createElement('div');
    element.innerHTML = html;
    return element;
};

describe('keywordRanges', () => {
    it('marks every case-insensitive match in the message text only', () => {
        const element = row(
            '<span>deploy bot</span><span data-search-text>Deploy now, then deploy again</span><span>Deploy</span>'
        );

        expect(keywordRanges(element, 'deploy').map(range => range.toString())).toEqual(['Deploy', 'deploy']);
    });

    it('keeps the offsets right when lower-casing would lengthen the text', () => {
        const element = row('<span data-search-text>İstanbul deploy</span>');

        expect(keywordRanges(element, 'deploy').map(range => range.toString())).toEqual(['deploy']);
        expect(keywordRanges(element, 'istanbul')).toHaveLength(0);
        expect(keywordRanges(element, 'İstanbul').map(range => range.toString())).toEqual(['İstanbul']);
    });

    it('treats the keyword as text, not a pattern', () => {
        const element = row('<span data-search-text>cost (a+b) and ab</span>');

        expect(keywordRanges(element, '(a+b)').map(range => range.toString())).toEqual(['(a+b)']);
    });
});
