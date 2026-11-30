import { parseBlocks } from '@chatic/design-system-chat-core';
import { blocksToPlainText } from '@chatic/design-system-chat-core';
import { stripMarkdown } from './stripMarkdown';

export const messagePlainText = (content?: string): string => {
    const blocks = parseBlocks(content);
    return blocks ? blocksToPlainText(blocks) : stripMarkdown(content ?? '');
};
