import { readFileSync } from 'fs';
import { join } from 'path';

import { EMOJI_CATEGORIES, emojiNameKey } from './emoji';
import { emojiSearchEntry, searchEmoji } from './searchEmoji';

const table = (lang: string, file: string): Record<string, string> =>
    JSON.parse(readFileSync(join(__dirname, '../../../../../public/locales', lang, `${file}.json`), 'utf-8'));

const ALL = EMOJI_CATEGORIES.flatMap(category => category.emojis);

const entriesOf = (lang: string) => {
    const names = table(lang, 'emoji');
    const keywords = table(lang, 'emoji-keywords');
    return ALL.map(emoji => emojiSearchEntry(emoji, names[emojiNameKey(emoji)], keywords[emojiNameKey(emoji)]));
};

describe('searchEmoji', () => {
    it.each(['ko', 'en'])('ships keywords for every curated emoji in %s', lang => {
        const keywords = table(lang, 'emoji-keywords');
        expect(ALL.filter(emoji => !keywords[emojiNameKey(emoji)])).toEqual([]);
    });

    it.each([
        ['축하', '🎉'],
        ['박수', '👏'],
        ['최고', '👍'],
        ['감사', '🙏'],
        ['커피', '☕'],
        ['하트', '❤️'],
        ['ㅋㅋ', '😆'],
    ])('finds %s in Korean', (query, emoji) => {
        expect(searchEmoji(entriesOf('ko'), query)).toContain(emoji);
    });

    it.each([
        ['clap', '👏'],
        ['THANKS', '🙏'],
        ['party', '🎉'],
    ])('finds %s in English whatever its case', (query, emoji) => {
        expect(searchEmoji(entriesOf('en'), query)).toContain(emoji);
    });

    const entries = [
        emojiSearchEntry('1', 'book', 'red bookmark|읽는 책'),
        emojiSearchEntry('2', 'bookworm', 'reader|책'),
        emojiSearchEntry('3', 'look', 'eyes|눈'),
    ];

    it('ranks an exact term over a prefix over a match inside', () => {
        expect(searchEmoji(entries, 'bookworm')).toEqual(['2']);
        expect(searchEmoji(entries, '책')).toEqual(['2', '1']);
        expect(searchEmoji(entries, 'book')).toEqual(['1', '2']);
    });

    it('matches the start of a word outside Hangul, never its middle', () => {
        expect(searchEmoji(entries, 'ook')).toEqual([]);
        expect(searchEmoji(entries, 'bookm')).toEqual(['1']);
    });

    it('needs every word of the query', () => {
        expect(searchEmoji(entries, 'book red')).toEqual(['1']);
        expect(searchEmoji(entries, 'book eyes')).toEqual([]);
    });

    it('ignores the jamo a syllable still being composed leaves at the end', () => {
        expect(searchEmoji(entries, '책ㅇ')).toEqual(['2', '1']);
    });

    it.each(['컾', '핱'])("keeps results while %s still holds the next syllable's consonant", query => {
        expect(searchEmoji(entriesOf('ko'), query)).not.toEqual([]);
    });

    it('finds an emoji pasted into the field, with or without its variation selector', () => {
        expect(searchEmoji(entriesOf('en'), '❤️')).toEqual(['❤️']);
        expect(searchEmoji(entriesOf('en'), '❤')).toEqual(['❤️']);
    });

    it('returns nothing for a blank query', () => {
        expect(searchEmoji(entries, '   ')).toEqual([]);
    });
});
