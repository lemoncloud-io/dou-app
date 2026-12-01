import { CodeHighlightNode, CodeNode } from '@lexical/code-core';
import { $isAutoLinkNode, $isLinkNode, AutoLinkNode, LinkNode } from '@lexical/link';
import { $isListItemNode, $isListNode, ListItemNode, ListNode, type ListType } from '@lexical/list';
import { QuoteNode } from '@lexical/rich-text';
import {
    BOLD_STAR,
    CODE,
    type ElementTransformer,
    INLINE_CODE,
    ITALIC_STAR,
    LINK,
    ORDERED_LIST,
    QUOTE,
    STRIKETHROUGH,
    type TextMatchTransformer,
    type Transformer,
    UNORDERED_LIST,
} from '@lexical/markdown';
import { $isTextNode, type ElementNode, type Klass, type LexicalNode } from 'lexical';

import {
    MSG_BOLD_CLASS,
    MSG_CODE_BLOCK_CLASS,
    MSG_CODE_INLINE_CLASS,
    MSG_QUOTE_CLASS,
} from '@chatic/design-system-chat-core';
import { BULLET_LINE_PATTERN, LIST_MAX_DEPTH, NUMBER_LINE_PATTERN } from '@chatic/runtime-react';
import { LABELLED_LINK_SOURCE, toLabelledLinkWords } from '../../../../shared';
import { MentionNode } from './MentionNode';

const LIST_LEVEL = '    ';

const $exportList = (list: ListNode, exportChildren: (node: ElementNode) => string, depth: number): string => {
    const lines: string[] = [];
    let index = 0;
    for (const item of list.getChildren()) {
        if (!$isListItemNode(item)) continue;
        const only = item.getFirstChild();
        if (item.getChildrenSize() === 1 && $isListNode(only)) {
            const nested = $exportList(only, exportChildren, depth + 1);
            if (nested) lines.push(nested);
            continue;
        }
        const text = exportChildren(item).replace(/\n+/g, ' ');
        if (!text.trim()) continue;
        const marker = list.getListType() === 'number' ? `${list.getStart() + index}.` : '-';
        lines.push(`${LIST_LEVEL.repeat(Math.min(depth, LIST_MAX_DEPTH))}${marker} ${text}`);
        index++;
    }
    return lines.join('\n');
};

const listTransformer = (type: ListType, base: ElementTransformer, regExp: RegExp): ElementTransformer => ({
    ...base,
    regExp,
    replace: (parent, children, match, isImport) => {
        if (isImport && match[1] && !$isListNode(parent.getPreviousSibling())) {
            const [text] = children;
            if ($isTextNode(text)) text.setTextContent(match[0] + text.getTextContent());
            return false;
        }
        return base.replace(parent, children, match, isImport);
    },
    export: (node, exportChildren) =>
        $isListNode(node) && (node.getListType() === 'number') === (type === 'number')
            ? $exportList(node, exportChildren, 0)
            : null,
});

const BULLET_LIST = listTransformer('bullet', UNORDERED_LIST, BULLET_LINE_PATTERN);
const NUMBER_LIST = listTransformer('number', ORDERED_LIST, NUMBER_LINE_PATTERN);

export const COMPOSER_TRANSFORMERS: Transformer[] = [
    CODE,
    QUOTE,
    BULLET_LIST,
    NUMBER_LIST,
    BOLD_STAR,
    ITALIC_STAR,
    STRIKETHROUGH,
    INLINE_CODE,
];

const WIRE_LINK: TextMatchTransformer = {
    ...LINK,
    importRegExp: new RegExp(LABELLED_LINK_SOURCE),
    regExp: new RegExp(`${LABELLED_LINK_SOURCE}$`),
    export: (node, exportChildren) => {
        if (!$isLinkNode(node) || $isAutoLinkNode(node)) return null;
        return `[${toLabelledLinkWords(exportChildren(node))}](${node.getURL()})`;
    },
};

export const WIRE_TRANSFORMERS: Transformer[] = [...COMPOSER_TRANSFORMERS, WIRE_LINK];

export const COMPOSER_NODES: Klass<LexicalNode>[] = [
    CodeNode,
    CodeHighlightNode,
    QuoteNode,
    ListNode,
    ListItemNode,
    MentionNode,
    LinkNode,
    AutoLinkNode,
];

export const COMPOSER_THEME = {
    paragraph: 'm-0',
    quote: MSG_QUOTE_CLASS,
    list: {
        ul: 'm-0 list-disc pl-6',
        ol: 'm-0 list-decimal pl-6',
        listitem: 'my-0.5',
        nested: { listitem: 'list-none' },
    },
    code: MSG_CODE_BLOCK_CLASS,
    link: 'composer-link',
    text: {
        bold: MSG_BOLD_CLASS,
        italic: 'italic',
        strikethrough: 'line-through',
        code: MSG_CODE_INLINE_CLASS,
    },
};
