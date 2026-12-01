import fc from 'fast-check';

import {
    extractFirstUrl,
    LIST_MAX_DEPTH,
    normalizeListIndent,
    toPlainPreview,
    toPlainText,
    tokenizeMessage,
    type MessageToken,
} from './messageTokens';

const urls = (text: string, truncated = false) =>
    tokenizeMessage(text, { truncated }).flatMap(token => (token.type === 'url' ? [token.value] : []));

const fastestRunMs = (run: () => void, budgetMs: number): number => {
    let fastest = Infinity;
    for (let attempt = 0; attempt < 3 && fastest >= budgetMs; attempt += 1) {
        const started = performance.now();
        run();
        fastest = Math.min(fastest, performance.now() - started);
    }
    return fastest;
};

describe('fastestRunMs', () => {
    it('stops at the first run that fits, so one slow run does not fail the budget', () => {
        const durations = [305, 12];
        let calls = 0;
        const now = jest.spyOn(performance, 'now').mockImplementation(() => {
            const run = Math.floor(calls / 2);
            const elapsed = calls % 2 === 0 ? 0 : (durations[run] ?? 0);
            calls += 1;
            return run * 1_000 + elapsed;
        });

        try {
            expect(fastestRunMs(() => undefined, 300)).toBe(12);
            expect(calls).toBe(4);
        } finally {
            now.mockRestore();
        }
    });

    it('reports a time over budget when every run is over it', () => {
        let calls = 0;
        const now = jest.spyOn(performance, 'now').mockImplementation(() => (calls++ % 2 === 0 ? 0 : 3_000));

        try {
            expect(fastestRunMs(() => undefined, 300)).toBe(3_000);
            expect(calls).toBe(6);
        } finally {
            now.mockRestore();
        }
    });
});

describe('tokenizeMessage', () => {
    it('returns nothing for empty text', () => {
        expect(tokenizeMessage('')).toEqual([]);
    });

    it('keeps text without URLs as a single run', () => {
        expect(tokenizeMessage('안녕하세요 반갑습니다')).toEqual([{ type: 'text', value: '안녕하세요 반갑습니다' }]);
    });

    it('splits a URL out of the surrounding text', () => {
        expect(tokenizeMessage('보세요 https://example.com/a 여기요')).toEqual([
            { type: 'text', value: '보세요 ' },
            { type: 'url', value: 'https://example.com/a' },
            { type: 'text', value: ' 여기요' },
        ]);
    });

    it('finds every URL in the message', () => {
        expect(urls('a https://one.com b http://two.com/x c')).toEqual(['https://one.com', 'http://two.com/x']);
    });

    it('matches http as well as https', () => {
        expect(urls('http://example.com')).toEqual(['http://example.com']);
    });

    it('does not match a bare domain without a scheme', () => {
        expect(urls('example.com/a and www.example.com')).toEqual([]);
    });

    it.each([
        ['https://example.com/a.', 'https://example.com/a'],
        ['https://example.com/a,', 'https://example.com/a'],
        ['https://example.com/a!!', 'https://example.com/a'],
        ['https://example.com/a?', 'https://example.com/a'],
        ['https://example.com/a…', 'https://example.com/a'],
    ])('strips trailing sentence punctuation from %s', (input, expected) => {
        expect(urls(`보세요 ${input}`)).toEqual([expected]);
    });

    it('returns stripped punctuation to the text run', () => {
        expect(tokenizeMessage('보세요 https://example.com/a.')).toEqual([
            { type: 'text', value: '보세요 ' },
            { type: 'url', value: 'https://example.com/a' },
            { type: 'text', value: '.' },
        ]);
    });

    it('drops an unbalanced closing bracket but keeps a balanced one', () => {
        expect(urls('(참고 https://example.com/a)')).toEqual(['https://example.com/a']);
        expect(urls('https://en.wikipedia.org/wiki/Foo_(bar)')).toEqual(['https://en.wikipedia.org/wiki/Foo_(bar)']);
    });

    it('repeats trimming until stable', () => {
        expect(urls('보세요 https://example.com/a).')).toEqual(['https://example.com/a']);
    });

    it('ignores a URL left unusable after trimming', () => {
        expect(urls('https://.')).toEqual([]);
        expect(tokenizeMessage('https://.')).toEqual([{ type: 'text', value: 'https://.' }]);
    });

    it('does not match across whitespace or quotes', () => {
        expect(urls('"https://example.com/a" <https://example.com/b>')).toEqual([
            'https://example.com/a',
            'https://example.com/b',
        ]);
    });

    describe('truncated', () => {
        it('leaves a URL that runs to the end of a truncated string as text', () => {
            const cut = '보세요 https://example.com/very/long/pa';
            expect(urls(cut, true)).toEqual([]);
            expect(tokenizeMessage(cut, { truncated: true })).toEqual([{ type: 'text', value: cut }]);
        });

        it('still links earlier URLs in the same truncated string', () => {
            const cut = 'a https://one.com b https://two.com/cut';
            expect(urls(cut, true)).toEqual(['https://one.com']);
        });

        it('links the trailing URL when the text was not truncated', () => {
            expect(urls('보세요 https://example.com/a')).toEqual(['https://example.com/a']);
        });

        it('keeps a trailing URL followed by other characters', () => {
            expect(urls('보세요 https://example.com/a 끝', true)).toEqual(['https://example.com/a']);
        });
    });
});

describe('extractFirstUrl', () => {
    it('returns the first URL', () => {
        expect(extractFirstUrl('a https://one.com b https://two.com')).toBe('https://one.com');
    });

    it('returns undefined when there is none', () => {
        expect(extractFirstUrl('링크 없는 메시지')).toBeUndefined();
    });

    it('applies the same trimming as the rendered link, so the cache key matches the href', () => {
        expect(extractFirstUrl('보세요 https://example.com/a.')).toBe('https://example.com/a');
    });

    it('finds a URL past the bubble truncation point', () => {
        const long = `${'가'.repeat(250)} https://example.com/late`;
        expect(extractFirstUrl(long)).toBe('https://example.com/late');
    });
});

describe('inline code', () => {
    it('splits a backtick pair out of the surrounding text', () => {
        expect(tokenizeMessage('배포는 `yarn deploy` 로')).toEqual([
            { type: 'text', value: '배포는 ' },
            { type: 'code', value: 'yarn deploy' },
            { type: 'text', value: ' 로' },
        ]);
    });

    it('finds every pair in the message', () => {
        expect(tokenizeMessage('`a` and `b`').filter(t => t.type === 'code')).toEqual([
            { type: 'code', value: 'a' },
            { type: 'code', value: 'b' },
        ]);
    });

    it('leaves an unclosed backtick as plain text', () => {
        expect(tokenizeMessage('이건 `중요해요')).toEqual([{ type: 'text', value: '이건 `중요해요' }]);
    });

    it('does not let a pair span a line break', () => {
        expect(tokenizeMessage('`시작\n끝`')).toEqual([{ type: 'text', value: '`시작\n끝`' }]);
    });

    it('ignores an empty pair', () => {
        expect(tokenizeMessage('``')).toEqual([{ type: 'text', value: '``' }]);
    });
});

describe('fenced code blocks', () => {
    it('parses the language tag and keeps the body', () => {
        expect(tokenizeMessage('```ts\nconst x = 1;\n```')).toEqual([
            { type: 'codeBlock', value: 'const x = 1;', lang: 'ts' },
        ]);
    });

    it('has no lang when the fence carries none', () => {
        expect(tokenizeMessage('```\nconst x = 1;\n```')).toEqual([
            { type: 'codeBlock', value: 'const x = 1;', lang: undefined },
        ]);
    });

    it('preserves interior line breaks', () => {
        const [token] = tokenizeMessage('```\na\nb\n```');
        expect(token).toEqual({ type: 'codeBlock', value: 'a\nb', lang: undefined });
    });

    it('keeps the surrounding text as its own runs, without the fence line breaks', () => {
        expect(tokenizeMessage('보세요:\n```\ncode\n```\n끝')).toEqual([
            { type: 'text', value: '보세요:' },
            { type: 'codeBlock', value: 'code', lang: undefined },
            { type: 'text', value: '끝' },
        ]);
    });

    it('handles a single-line fence', () => {
        expect(tokenizeMessage('```code```')).toEqual([{ type: 'codeBlock', value: 'code', lang: undefined }]);
    });

    it('leaves an unterminated fence as plain text', () => {
        expect(tokenizeMessage('```ts\nconst x = 1;')).toEqual([{ type: 'text', value: '```ts\nconst x = 1;' }]);
    });

    it('treats a fence left open by truncation as closed', () => {
        expect(tokenizeMessage('```ts\nconst x = 1;', { truncated: true })).toEqual([
            { type: 'codeBlock', value: 'const x = 1;', lang: 'ts' },
        ]);
    });

    it('a first line that is not a bare language tag is code, not an info string', () => {
        expect(tokenizeMessage('```\nconst x = fetch(1);\n```')).toEqual([
            { type: 'codeBlock', value: 'const x = fetch(1);', lang: undefined },
        ]);
    });
});

describe('fence run length', () => {
    it('pairs a four-backtick fence with its own closing run, keeping the ``` inside as code', () => {
        expect(tokenizeMessage('````\nuse ```js\n````')).toEqual([
            { type: 'codeBlock', value: 'use ```js', lang: undefined },
        ]);
    });

    it('keeps shorter backtick runs inside a longer fence as code', () => {
        expect(tokenizeMessage('before\n````\na ``` b `` c\n````\nafter')).toEqual([
            { type: 'text', value: 'before' },
            { type: 'codeBlock', value: 'a ``` b `` c', lang: undefined },
            { type: 'text', value: 'after' },
        ]);
    });

    it('lets a longer closing run close the block and consumes all of it', () => {
        expect(tokenizeMessage('```code`````')).toEqual([{ type: 'codeBlock', value: 'code', lang: undefined }]);
    });

    it('still reads the language tag after a longer opening run', () => {
        expect(tokenizeMessage('````md\n```js\nx\n```\n````')).toEqual([
            { type: 'codeBlock', value: '```js\nx\n```', lang: 'md' },
        ]);
    });

    it('leaves an unterminated longer fence as plain text, every backtick of it', () => {
        expect(tokenizeMessage('````\nuse ```js')).toEqual([{ type: 'text', value: '````\nuse ```js' }]);
    });

    it('closes an unterminated longer fence at the cut without stopping at a shorter run inside it', () => {
        expect(tokenizeMessage('````\nuse ```js', { truncated: true })).toEqual([
            { type: 'codeBlock', value: 'use ```js', lang: undefined },
        ]);
    });

    it('keeps a URL after an inner ``` inside the block, for the bubble and the unfurl alike', () => {
        const text = '````\nsee ```\nhttps://inside.example.com/x\n````';
        expect(urls(text)).toEqual([]);
        expect(extractFirstUrl(text)).toBeUndefined();
    });

    it('previews a four-backtick block by its first line', () => {
        expect(toPlainPreview('````\nuse ```js\n````')).toBe('use ```js');
    });
});

describe('code wins over URLs', () => {
    it('does not link a URL inside a fenced block', () => {
        const tokens = tokenizeMessage("```ts\nfetch('https://api.example.com');\n```");
        expect(tokens.some(t => t.type === 'url')).toBe(false);
        expect(tokens[0]).toMatchObject({ type: 'codeBlock' });
    });

    it('does not link a URL inside inline code', () => {
        const tokens = tokenizeMessage('`https://api.example.com` 를 부른다');
        expect(tokens.some(t => t.type === 'url')).toBe(false);
    });

    it('still links a URL outside the code', () => {
        const tokens = tokenizeMessage('```\ncode\n```\n참고 https://example.com/a');
        expect(tokens.filter(t => t.type === 'url')).toEqual([{ type: 'url', value: 'https://example.com/a' }]);
    });

    it('extractFirstUrl skips code and finds the first real URL', () => {
        expect(extractFirstUrl("```\nfetch('https://inside.example.com')\n```\n밖 https://outside.example.com")).toBe(
            'https://outside.example.com'
        );
    });

    it('extractFirstUrl returns undefined when the only URL is in code', () => {
        expect(extractFirstUrl('`https://inside.example.com`')).toBeUndefined();
    });

    it('tokenizes a message mixing text, fence, inline code and a URL in order', () => {
        const tokens = tokenizeMessage('먼저 https://a.com\n```ts\nx\n```\n그리고 `npm i`');
        expect(tokens.map(t => t.type)).toEqual(['text', 'url', 'codeBlock', 'text', 'code']);
    });
});

describe('toPlainPreview', () => {
    it('strips inline backticks', () => {
        expect(toPlainPreview('배포는 `yarn deploy` 로')).toBe('배포는 yarn deploy 로');
    });

    it('collapses a fenced block to its first line', () => {
        expect(toPlainPreview('```ts\nconst x = 1;\nconst y = 2;\n```')).toBe('const x = 1;');
    });

    it('does not glue the text before a fenced block onto its first line', () => {
        expect(toPlainPreview('참고\n```sh\nnx build web\nnx deploy web\n```')).toBe('참고\nnx build web');
    });

    it('leaves ordinary text untouched', () => {
        expect(toPlainPreview('안녕하세요 https://example.com/a')).toBe('안녕하세요 https://example.com/a');
    });

    it('keeps an unclosed backtick, since it is not code', () => {
        expect(toPlainPreview('이건 `중요해요')).toBe('이건 `중요해요');
    });

    it('returns an empty string for empty input', () => {
        expect(toPlainPreview('')).toBe('');
    });
});

describe('toPlainText', () => {
    it('keeps every line of a fenced block', () => {
        expect(toPlainText('```ts\nconst x = 1;\nconst y = 2;\n```')).toBe('const x = 1;\nconst y = 2;');
    });

    it('keeps a fenced block on its own line beside text', () => {
        expect(toPlainText('앞\n```\nb\n```\n뒤')).toBe('앞\nb\n뒤');
        expect(toPlainText('```\nb\n```\n```\nd\n```')).toBe('b\nd');
    });

    it('adds no break where an inline fence already has spaces around it', () => {
        expect(toPlainText('a ```b``` c')).toBe('a b c');
    });

    it('drops markup the same way toPlainPreview does', () => {
        expect(toPlainText('배포는 `yarn deploy` 로, [가이드](https://example.com/a) 참고')).toBe(
            '배포는 yarn deploy 로, 가이드 참고'
        );
    });

    it('returns an empty string for empty input', () => {
        expect(toPlainText('')).toBe('');
    });
});

describe('adversarial input', () => {
    const budgetMs = 300;

    it('trims a long punctuation run in linear time', () => {
        expect(fastestRunMs(() => toPlainPreview(`https://a${'.'.repeat(60_000)}x`), budgetMs)).toBeLessThan(budgetMs);
    });

    it('trims a long alternating bracket/punctuation run in linear time', () => {
        expect(fastestRunMs(() => toPlainPreview(`https://a${').'.repeat(20_000)}`), budgetMs)).toBeLessThan(budgetMs);
    });

    it('rejects a long series of ever-shorter unclosed fences within budget', () => {
        const runs = Array.from({ length: 344 }, (_, index) => '`'.repeat(346 - index)).join('a');
        expect(fastestRunMs(() => toPlainPreview(runs), budgetMs)).toBeLessThan(budgetMs);
    });

    it('still trims correctly after the rewrite', () => {
        expect(extractFirstUrl('보세요 https://example.com/a...')).toBe('https://example.com/a');
        expect(extractFirstUrl('(see https://example.com/a)')).toBe('https://example.com/a');
        expect(extractFirstUrl('https://en.wikipedia.org/wiki/Foo_(bar)')).toBe(
            'https://en.wikipedia.org/wiki/Foo_(bar)'
        );
    });
});

describe('extractFirstUrl and the bubble agree about code', () => {
    it('skips a URL under a fence the bubble closes at the cut', () => {
        const text = `\`\`\`\n${'가'.repeat(250)} https://inside.example.com/x`;
        expect(extractFirstUrl(text, true)).toBeUndefined();
        expect(extractFirstUrl(text, false)).toBe('https://inside.example.com/x');
    });

    it('still finds a trailing URL past the truncation point', () => {
        const long = `${'가'.repeat(250)} https://example.com/late`;
        expect(extractFirstUrl(long, true)).toBe('https://example.com/late');
    });
});

describe('toPlainPreview — blank leading line', () => {
    it('takes the first non-empty line of a block', () => {
        expect(toPlainPreview('```\n\nhello\n```')).toBe('hello');
    });

    it('returns empty for a block with no content', () => {
        expect(toPlainPreview('```\n```')).toBe('');
    });
});

describe('labelled links', () => {
    it('reads [label](url) as one link carrying its label', () => {
        expect(tokenizeMessage('see [the docs](https://example.com/a) here')).toEqual([
            { type: 'text', value: 'see ' },
            { type: 'url', value: 'https://example.com/a', label: 'the docs' },
            { type: 'text', value: ' here' },
        ]);
    });

    it('leaves a label pointing anywhere but http(s) as text', () => {
        expect(urls('[x](javascript:alert(1))')).toEqual([]);
    });

    it('reads a labelled link with no host as text, as the desktop reader does', () => {
        expect(urls('[x](https:///a)')).toEqual([]);
    });

    it('keeps a labelled link inside code literal', () => {
        expect(urls('`[x](https://example.com)`')).toEqual([]);
    });

    it('unfurls the address and previews the label', () => {
        expect(extractFirstUrl('[the docs](https://example.com/a)')).toBe('https://example.com/a');
        expect(toPlainPreview('see [the docs](https://example.com/a)')).toBe('see the docs');
    });
});

describe('inline marks', () => {
    it('reads bold, italic and strikethrough', () => {
        expect(tokenizeMessage('**굵게** *기울임* ~~취소~~')).toEqual([
            { type: 'bold', children: [{ type: 'text', value: '굵게' }] },
            { type: 'text', value: ' ' },
            { type: 'italic', children: [{ type: 'text', value: '기울임' }] },
            { type: 'text', value: ' ' },
            { type: 'strike', children: [{ type: 'text', value: '취소' }] },
        ]);
    });

    it('reads **x** as bold, not as italic around stars', () => {
        expect(tokenizeMessage('**x**')).toEqual([{ type: 'bold', children: [{ type: 'text', value: 'x' }] }]);
    });

    it('leaves a mark with no closing marker as text', () => {
        expect(tokenizeMessage('2 * 3 = 6')).toEqual([{ type: 'text', value: '2 * 3 = 6' }]);
        expect(tokenizeMessage('**약속 ~~취소')).toEqual([{ type: 'text', value: '**약속 ~~취소' }]);
    });

    it('does not carry a mark across a line break', () => {
        expect(tokenizeMessage('*a\nb*')).toEqual([{ type: 'text', value: '*a\nb*' }]);
    });

    it('keeps marks inside code literal', () => {
        expect(tokenizeMessage('`**x**`')).toEqual([{ type: 'code', value: '**x**' }]);
        expect(tokenizeMessage('```\n**x**\n```')).toEqual([{ type: 'codeBlock', value: '**x**', lang: undefined }]);
    });

    it('reads bold and italic on the same words as both, with no asterisks left over', () => {
        expect(tokenizeMessage('***123123***')).toEqual([
            { type: 'bold', children: [{ type: 'italic', children: [{ type: 'text', value: '123123' }] }] },
        ]);
        expect(toPlainPreview('***123123***')).toBe('123123');
    });

    it('reads italic inside part of a bold run, and bold inside an italic one', () => {
        expect(tokenizeMessage('**a *b* c** *d **e** f*')).toEqual([
            {
                type: 'bold',
                children: [
                    { type: 'text', value: 'a ' },
                    { type: 'italic', children: [{ type: 'text', value: 'b' }] },
                    { type: 'text', value: ' c' },
                ],
            },
            { type: 'text', value: ' ' },
            {
                type: 'italic',
                children: [
                    { type: 'text', value: 'd ' },
                    { type: 'bold', children: [{ type: 'text', value: 'e' }] },
                    { type: 'text', value: ' f' },
                ],
            },
        ]);
    });

    it('reads strikethrough stacked with bold', () => {
        expect(tokenizeMessage('**~~gone~~**')).toEqual([
            { type: 'bold', children: [{ type: 'strike', children: [{ type: 'text', value: 'gone' }] }] },
        ]);
    });

    it('keeps separate bold runs on one line apart', () => {
        expect(tokenizeMessage('**a** and **b**')).toEqual([
            { type: 'bold', children: [{ type: 'text', value: 'a' }] },
            { type: 'text', value: ' and ' },
            { type: 'bold', children: [{ type: 'text', value: 'b' }] },
        ]);
    });

    it('does not link an address inside a mark', () => {
        expect(tokenizeMessage('**https://example.com/a**')).toEqual([
            { type: 'bold', children: [{ type: 'text', value: 'https://example.com/a' }] },
        ]);
        expect(extractFirstUrl('**https://example.com/a**')).toBeUndefined();
    });

    it('keeps a mark-like run inside an address part of the address', () => {
        expect(urls('https://example.com/a*b*')).toEqual(['https://example.com/a*b*']);
    });

    it('still reads a mark right after a trimmed address', () => {
        expect(tokenizeMessage('https://example.com/a. **끝**')).toEqual([
            { type: 'url', value: 'https://example.com/a' },
            { type: 'text', value: '. ' },
            { type: 'bold', children: [{ type: 'text', value: '끝' }] },
        ]);
    });

    it('leaves a mark cut off by truncation as text', () => {
        expect(tokenizeMessage('앞 **잘린', { truncated: true })).toEqual([{ type: 'text', value: '앞 **잘린' }]);
    });

    it('previews marked words without their markers', () => {
        expect(toPlainPreview('**굵게** *기울임* ~~취소~~')).toBe('굵게 기울임 취소');
    });
});

describe('quotes', () => {
    it('groups consecutive > lines into one quote, without their markers', () => {
        expect(tokenizeMessage('앞\n> 첫째\n> 둘째\n뒤')).toEqual([
            { type: 'text', value: '앞' },
            { type: 'quote', children: [{ type: 'text', value: '첫째\n둘째' }] },
            { type: 'text', value: '뒤' },
        ]);
    });

    it('reads marks, code and links inside a quote', () => {
        expect(tokenizeMessage('> **a** `b` https://example.com/c')).toEqual([
            {
                type: 'quote',
                children: [
                    { type: 'bold', children: [{ type: 'text', value: 'a' }] },
                    { type: 'text', value: ' ' },
                    { type: 'code', value: 'b' },
                    { type: 'text', value: ' ' },
                    { type: 'url', value: 'https://example.com/c' },
                ],
            },
        ]);
    });

    it('keeps the blank line the sender left before a quote in the text run', () => {
        expect(tokenizeMessage('앞\n\n> 인용')).toEqual([
            { type: 'text', value: '앞\n' },
            { type: 'quote', children: [{ type: 'text', value: '인용' }] },
        ]);
    });

    it('leaves a line where > is not followed by a space as text', () => {
        expect(tokenizeMessage('좋아요\n>_< 고마워')).toEqual([{ type: 'text', value: '좋아요\n>_< 고마워' }]);
        expect(toPlainPreview('>.< 헐')).toBe('>.< 헐');
    });

    it('reads a bare > line as an empty quote line', () => {
        expect(tokenizeMessage('> a\n>\n> b')).toEqual([
            { type: 'quote', children: [{ type: 'text', value: 'a\n\nb' }] },
        ]);
    });

    it('does not read > in the middle of a line as a quote', () => {
        expect(tokenizeMessage('a > b')).toEqual([{ type: 'text', value: 'a > b' }]);
    });

    it('leaves > inside a fence as code', () => {
        expect(tokenizeMessage('```\n> x\n```')).toEqual([{ type: 'codeBlock', value: '> x', lang: undefined }]);
    });

    it('unfurls an address inside a quote', () => {
        expect(extractFirstUrl('> https://example.com/q')).toBe('https://example.com/q');
    });

    it('leaves a quoted address cut by truncation as text', () => {
        expect(tokenizeMessage('> https://example.com/q', { truncated: true })).toEqual([
            { type: 'quote', children: [{ type: 'text', value: 'https://example.com/q' }] },
        ]);
    });

    it('flattens marks, a quote and a fence together for search', () => {
        expect(toPlainText('**a**\n> q\n```\nx\ny\n```')).toBe('a\nq\nx\ny');
    });

    it('previews a quote without its markers, keeping its line breaks', () => {
        expect(toPlainPreview('앞\n> 인용\n뒤')).toBe('앞\n인용\n뒤');
    });
});

describe('adversarial input — marks', () => {
    const budgetMs = 300;

    it('scans long runs of mark characters in linear time', () => {
        const scanAll = () => {
            toPlainPreview('*'.repeat(60_000));
            toPlainPreview(`**${'a*'.repeat(30_000)}`);
            toPlainPreview('~'.repeat(60_000));
            toPlainPreview('> \n'.repeat(20_000));
        };
        expect(fastestRunMs(scanAll, budgetMs)).toBeLessThan(budgetMs);
    });
});

const listItems = (text: string) =>
    tokenizeMessage(text).flatMap(token =>
        token.type === 'list'
            ? token.items.map(item => ({
                  depth: item.depth,
                  kind: item.kind,
                  marker: item.marker,
                  text: item.children.map(child => ('value' in child ? child.value : '')).join(''),
              }))
            : []
    );

describe('lists', () => {
    it('reads "- " and "N. " lines into one list token between the text around it', () => {
        const tokens = tokenizeMessage('intro\n- a\n- b\nafter');
        expect(tokens.map(token => token.type)).toEqual(['text', 'list', 'text']);
        expect(listItems('- a\n- b')).toEqual([
            { depth: 0, kind: 'bullet', marker: '-', text: 'a' },
            { depth: 0, kind: 'bullet', marker: '-', text: 'b' },
        ]);
    });

    it('keeps the numbers as written and mixes kinds across levels', () => {
        expect(listItems('3. a\n4. b\n    * c')).toEqual([
            { depth: 0, kind: 'number', marker: '3.', text: 'a' },
            { depth: 0, kind: 'number', marker: '4.', text: 'b' },
            { depth: 1, kind: 'bullet', marker: '*', text: 'c' },
        ]);
    });

    it('nests by two or four spaces, never deeper than the item before plus one, and at most three levels', () => {
        const depths = (text: string) => listItems(text).map(item => item.depth);
        expect(depths('- a\n  - b\n    - c')).toEqual([0, 1, 2]);
        expect(depths('- a\n    - b\n        - c')).toEqual([0, 1, 2]);
        expect(depths('- a\n        - b')).toEqual([0, 1]);
        expect(depths('- a\n  - b\n    - c\n      - d')).toEqual([0, 1, 2, LIST_MAX_DEPTH]);
        expect(depths('- a\n\t- b')).toEqual([0, 1]);
    });

    it.each([
        ['a decimal', '1.5배 올랐다'],
        ['a negative number', '-3도'],
        ['a four-digit year', '2026. 회의'],
        ['a plus sign', '+ a'],
        ['an indented first line', '  - a'],
        ['a dash with no space', '-a'],
        ['a dash inside a code block', '```\n- x\n```'],
        ['a dash inside a quote', '> - a'],
    ])('does not read %s as a list', (_name, text) => {
        expect(tokenizeMessage(text).some(token => token.type === 'list')).toBe(false);
    });

    it('ends the list at the first line without a marker', () => {
        expect(tokenizeMessage('- a\nnot an item\n- b').map(token => token.type)).toEqual(['list', 'text', 'list']);
    });

    it('keeps the marks and links of an item', () => {
        const [list] = tokenizeMessage('- **bold** https://example.com/a');
        expect(list?.type).toBe('list');
        const children = list?.type === 'list' ? list.items[0]?.children : [];
        expect(children?.map(child => child.type)).toEqual(['bold', 'text', 'url']);
    });

    it('finds the first link inside a list item', () => {
        expect(extractFirstUrl('- see https://example.com/list')).toBe('https://example.com/list');
    });

    it('flattens a list to its lines, markers and indentation kept', () => {
        expect(toPlainText('intro\n- a\n    1. b\nend')).toBe('intro\n- a\n  1. b\nend');
        expect(toPlainPreview('- **a**\n- b')).toBe('- a\n- b');
    });

    const word = fc.stringMatching(/^[a-z가-힣]{1,8}$/);
    const items = fc
        .array(fc.record({ step: fc.integer({ min: -3, max: 1 }), bullet: fc.boolean(), text: word }), {
            minLength: 1,
            maxLength: 12,
        })
        .map(rows => {
            let depth = 0;
            return rows.map((row, index) => {
                depth = index === 0 ? 0 : Math.max(0, Math.min(LIST_MAX_DEPTH, depth + row.step));
                return { depth, kind: row.bullet ? 'bullet' : 'number', text: row.text };
            });
        });
    const wire = (rows: { depth: number; kind: string; text: string }[], unit: number) =>
        rows.map(row => `${' '.repeat(row.depth * unit)}${row.kind === 'bullet' ? '-' : '1.'} ${row.text}`).join('\n');

    it('reads the same items from two-space and four-space indentation', () => {
        fc.assert(
            fc.property(items, rows => {
                const expected = rows.map(row => ({ depth: row.depth, kind: row.kind, text: row.text }));
                const read = (unit: number) =>
                    listItems(wire(rows, unit)).map(({ depth, kind, text }) => ({ depth, kind, text }));
                expect(read(4)).toEqual(expected);
                expect(read(2)).toEqual(expected);
            })
        );
    });

    it('never yields a depth outside the cap or a jump of more than one level', () => {
        const line = fc
            .tuple(fc.stringMatching(/^[ \t]{0,12}$/), fc.constantFrom('- ', '* ', '1. ', '42. ', 'x ', ''), word)
            .map(parts => parts.join(''));
        fc.assert(
            fc.property(fc.array(line, { maxLength: 15 }), lines => {
                const depths = listItems(lines.join('\n')).map(item => item.depth);
                depths.forEach((depth, index) => {
                    expect(depth).toBeGreaterThanOrEqual(0);
                    expect(depth).toBeLessThanOrEqual(LIST_MAX_DEPTH);
                    if (index > 0) expect(depth).toBeLessThanOrEqual((depths[index - 1] ?? 0) + 1);
                });
            })
        );
    });

    it('keeps every word of every item, in order, in the plain text', () => {
        fc.assert(
            fc.property(items, rows => {
                const plain = toPlainText(wire(rows, 2));
                let from = 0;
                for (const row of rows) {
                    const at = plain.indexOf(row.text, from);
                    expect(at).toBeGreaterThanOrEqual(from);
                    from = at + row.text.length;
                }
            })
        );
    });

    it('rewrites list indentation to four spaces a level and is stable after that', () => {
        fc.assert(
            fc.property(items, rows => {
                const normal = normalizeListIndent(wire(rows, 2));
                expect(normal).toBe(wire(rows, 4));
                expect(normalizeListIndent(normal)).toBe(normal);
            })
        );
        expect(normalizeListIndent('text\n  - not a list')).toBe('text\n  - not a list');
    });

    it('types a list token as a message token', () => {
        const token: MessageToken = { type: 'list', items: [] };
        expect(token.type).toBe('list');
    });
});
