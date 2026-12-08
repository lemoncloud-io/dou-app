import { $isAutoLinkNode, $isLinkNode } from '@lexical/link';
import { LINK, type TextMatchTransformer, type Transformer } from '@lexical/markdown';
import type { Klass, LexicalNode } from 'lexical';

import { COMPOSER_BASE_NODES, COMPOSER_TRANSFORMERS } from '@chatic/design-system-chat-core';
import { LABELLED_LINK_SOURCE, toLabelledLinkWords } from '../../../../shared';
import { MentionNode } from './MentionNode';

export { COMPOSER_THEME, COMPOSER_TRANSFORMERS } from '@chatic/design-system-chat-core';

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

export const COMPOSER_NODES: Klass<LexicalNode>[] = [...COMPOSER_BASE_NODES, MentionNode];
