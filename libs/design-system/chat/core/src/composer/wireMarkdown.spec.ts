import { describe, expect, it } from 'vitest';

import {
    $createLineBreakNode,
    $createParagraphNode,
    $createTextNode,
    $getRoot,
    createEditor,
    type LexicalEditor,
} from 'lexical';
import { $isListNode } from '@lexical/list';

import { COMPOSER_BASE_NODES } from './composerMarkdown';
import { $importComposerMarkdownAt, readComposerMarkdownWithCaret } from './composerCaret';
import { $exportComposerMarkdown, $exportComposerMessage, $importComposerMarkdown } from './wireMarkdown';

const makeEditor = (): LexicalEditor =>
    createEditor({
        namespace: 'composer-markdown-spec',
        nodes: COMPOSER_BASE_NODES,
        onError: error => {
            throw error;
        },
    });

const roundTrip = (wire: string): string => {
    const editor = makeEditor();
    editor.update(() => $importComposerMarkdown(wire), { discrete: true });
    return editor.read(() => $exportComposerMarkdown());
};

const firstBlockIsList = (wire: string): boolean => {
    const editor = makeEditor();
    editor.update(() => $importComposerMarkdown(wire), { discrete: true });
    return editor.read(() => $isListNode($getRoot().getFirstChild()));
};

describe('composer markdown', () => {
    it.each([
        '- one\n- two',
        '1. one\n2. two',
        '- one\n    - nested\n        - deeper',
        '**bold** and *italic* and ~~gone~~ and `code`',
        '**bold *both***',
        '> quoted',
        '```\n- not a list\n```',
        'a \\* literal star',
    ])('keeps %j through import and export', wire => {
        expect(roundTrip(wire)).toBe(wire);
    });

    it.each(['- a', '* a', '1. a', '999. a'])('reads %j as a list', wire => {
        expect(firstBlockIsList(wire)).toBe(true);
    });

    it.each(['+ a', '2026. meeting', '-a', '1.a'])('keeps %j as text', wire => {
        expect(firstBlockIsList(wire)).toBe(false);
        expect(roundTrip(wire)).toBe(wire);
    });

    it('writes a bullet marker as a dash', () => {
        expect(roundTrip('* a\n* b')).toBe('- a\n- b');
    });

    it('drops empty list items on export', () => {
        expect(roundTrip('- a\n- \n- b')).toBe('- a\n- b');
    });

    it('exports nothing for a blank composer', () => {
        const editor = makeEditor();
        editor.update(() => $importComposerMarkdown('   '), { discrete: true });
        expect(editor.read(() => $exportComposerMessage())).toBe('');
    });
});

describe('composer caret', () => {
    const caretAfterImport = (markdown: string, caret: number) => {
        const editor = makeEditor();
        editor.update(() => $importComposerMarkdownAt(markdown, caret), { discrete: true });
        return readComposerMarkdownWithCaret(editor, COMPOSER_BASE_NODES);
    };

    it.each([
        ['hello @jo', 9],
        ['hello @jo', 6],
        ['**bold** @jo', 12],
        ['**bold** @jo', 3],
        ['- one\n- two @a', 14],
        ['- one\n- two @a', 2],
        ['1. one\n    - deep @x', 20],
        ['line one\nline two', 9],
        ['', 0],
    ])('maps %j at %i back to the same place', (markdown, caret) => {
        expect(caretAfterImport(markdown, caret)).toEqual({ markdown, caret });
    });

    it.each([
        ['abc ', 4, '**abc** ', 8],
        [' abc', 0, ' **abc**', 0],
        ['abc', 3, '**abc**', 5],
    ])(
        'reads bold %j at %i as a caret outside the closing marks when whitespace moves out',
        (text, offset, md, caret) => {
            const editor = makeEditor();
            editor.update(
                () => {
                    const bold = $createTextNode(text).toggleFormat('bold');
                    $getRoot().clear().append($createParagraphNode().append(bold));
                    bold.select(offset, offset);
                },
                { discrete: true }
            );
            expect(readComposerMarkdownWithCaret(editor, COMPOSER_BASE_NODES)).toEqual({ markdown: md, caret });
        }
    );

    it.each(['hello @jo there', '안녕하세요 @민수', 'line one\nline two'])(
        'maps every caret in %j back to the same place',
        markdown => {
            for (let caret = 0; caret <= markdown.length; caret++) {
                expect(caretAfterImport(markdown, caret)).toEqual({ markdown, caret });
            }
        }
    );

    it('counts a line break before the caret in a plain line', () => {
        const editor = makeEditor();
        editor.update(
            () => {
                const paragraph = $createParagraphNode();
                $getRoot()
                    .clear()
                    .append(paragraph.append($createTextNode('ab'), $createLineBreakNode(), $createTextNode('cd')));
                paragraph.select(2, 2);
            },
            { discrete: true }
        );
        expect(readComposerMarkdownWithCaret(editor, COMPOSER_BASE_NODES)).toEqual({ markdown: 'ab\ncd', caret: 3 });
    });

    it('puts the caret at the end when the editor has no selection', () => {
        const editor = makeEditor();
        editor.update(() => $importComposerMarkdown('abc'), { discrete: true });
        expect(readComposerMarkdownWithCaret(editor, COMPOSER_BASE_NODES)).toEqual({ markdown: 'abc', caret: 3 });
    });
});
