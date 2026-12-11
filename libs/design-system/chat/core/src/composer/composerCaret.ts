import type { Transformer } from '@lexical/markdown';
import { $dfs } from '@lexical/utils';
import {
    $createTextNode,
    $getRoot,
    $getSelection,
    $isElementNode,
    $isRangeSelection,
    $isTextNode,
    createEditor,
    type Klass,
    type LexicalEditor,
    type LexicalNode,
} from 'lexical';

import { COMPOSER_TRANSFORMERS } from './composerMarkdown';
import { $exportComposerMarkdown, $importComposerMarkdown } from './wireMarkdown';

const CARET_CANDIDATES = Array.from({ length: 16 }, (_, i) => String.fromCharCode(0xe010 + i));

const pickCaretMark = (text: string): string => {
    const mark = CARET_CANDIDATES.find(char => !text.includes(char));
    if (mark === undefined) throw new Error('text uses every caret mark');
    return mark;
};

interface CaretPoint {
    path: number[];
    offset: number;
    isText: boolean;
}

const $readCaretPoint = (): CaretPoint | null => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return null;
    const { anchor } = selection;
    const path: number[] = [];
    let node: LexicalNode | null = anchor.getNode();
    while (node && node.getParent()) {
        path.unshift(node.getIndexWithinParent());
        node = node.getParent();
    }
    return { path, offset: anchor.offset, isText: anchor.type === 'text' };
};

const $nodeAtPath = (path: readonly number[]): LexicalNode | null => {
    let node: LexicalNode | null = $getRoot();
    for (const index of path) {
        if (!$isElementNode(node)) return null;
        node = node.getChildAtIndex(index);
    }
    return node;
};

export interface ComposerMarkdownWithCaret {
    markdown: string;
    caret: number;
}

const $plainLineCaret = (point: CaretPoint): number | null => {
    const root = $getRoot();
    if (root.getChildrenSize() !== 1 || point.path[0] !== 0) return null;
    const line = root.getFirstChild();
    if (!$isElementNode(line) || line.isInline()) return null;
    const children = line.getChildren();
    if (children.some(child => $isElementNode(child))) return null;
    const sizeBefore = (count: number) =>
        children.slice(0, count).reduce((size, child) => size + child.getTextContentSize(), 0);
    if (point.path.length === 1) return point.isText ? null : sizeBefore(point.offset);
    if (point.path.length !== 2 || !point.isText) return null;
    return sizeBefore(point.path[1]) + point.offset;
};

export const readComposerMarkdownWithCaret = (
    editor: LexicalEditor,
    nodes: readonly Klass<LexicalNode>[],
    transformers: Transformer[] = COMPOSER_TRANSFORMERS
): ComposerMarkdownWithCaret => {
    const state = editor.getEditorState();
    const { markdown, point, text, plainCaret } = state.read(() => {
        const caretPoint = $readCaretPoint();
        return {
            markdown: $exportComposerMarkdown(transformers),
            point: caretPoint,
            text: $getRoot().getTextContent(),
            plainCaret: caretPoint ? $plainLineCaret(caretPoint) : null,
        };
    });
    if (!point) return { markdown, caret: markdown.length };
    if (plainCaret !== null && markdown === text) return { markdown, caret: plainCaret };
    const mark = pickCaretMark(text + markdown);
    const exportWithMark = (apart: boolean): number => {
        const scratch = createEditor({
            namespace: 'composer-caret',
            nodes: [...nodes],
            onError: error => {
                throw error;
            },
        });
        scratch.setEditorState(scratch.parseEditorState(state.toJSON()));
        scratch.update(() => $insertCaretMark(point, mark, apart), { discrete: true });
        const marked = scratch.read(() => $exportComposerMarkdown(transformers));
        const at = marked.indexOf(mark);
        return at !== -1 && marked.slice(0, at) + marked.slice(at + mark.length) === markdown ? at : -1;
    };
    const inside = exportWithMark(false);
    if (inside !== -1) return { markdown, caret: inside };
    const apart = exportWithMark(true);
    return { markdown, caret: apart === -1 ? markdown.length : apart };
};

const $insertCaretMark = (point: CaretPoint, mark: string, apart: boolean): void => {
    const node = $nodeAtPath(point.path);
    if ($isTextNode(node) && point.isText) {
        const content = node.getTextContent();
        if (!apart) {
            node.setTextContent(content.slice(0, point.offset) + mark + content.slice(point.offset));
            return;
        }
        const markNode = $createTextNode(mark);
        if (point.offset === 0) node.insertBefore(markNode);
        else if (point.offset >= content.length) node.insertAfter(markNode);
        else node.splitText(point.offset)[0].insertAfter(markNode);
        return;
    }
    if ($isElementNode(node)) {
        const markNode = $createTextNode(mark);
        const before = node.getChildAtIndex(point.offset - 1);
        if (before) before.insertAfter(markNode);
        else node.splice(0, 0, [markNode]);
    }
};

export const $importComposerMarkdownAt = (
    markdown: string,
    caret: number,
    transformers: Transformer[] = COMPOSER_TRANSFORMERS
): void => {
    const mark = pickCaretMark(markdown);
    const at = Math.max(0, Math.min(caret, markdown.length));
    $importComposerMarkdown(markdown.slice(0, at) + mark + markdown.slice(at), transformers);
    for (const { node } of $dfs()) {
        if (!$isTextNode(node)) continue;
        const content = node.getTextContent();
        const offset = content.indexOf(mark);
        if (offset === -1) continue;
        const rest = content.slice(0, offset) + content.slice(offset + mark.length);
        if (rest) {
            node.setTextContent(rest);
            node.select(offset, offset);
            return;
        }
        const parent = node.getParentOrThrow();
        const index = node.getIndexWithinParent();
        node.remove();
        parent.select(index, index);
        return;
    }
    $getRoot().selectEnd();
};
