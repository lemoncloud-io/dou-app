import { $isCodeNode } from '@lexical/code-core';
import { $dfs } from '@lexical/utils';
import { $isTextNode, type TextNode } from 'lexical';

import { $exportComposerMarkdown, $hasMessageText, $importComposerMarkdown } from '@chatic/design-system-chat-core';
import type { ChatMentionBody } from '@chatic/runtime-react';

import { GROUP_MENTIONS, MENTION_TOKEN_SOURCE } from '../../../../shared';
import { WIRE_TRANSFORMERS } from './editorConfig';
import { $createMentionNode, $isMentionNode } from './MentionNode';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const $restoreMentions = (names: readonly string[]): void => {
    const listed = [...new Set([...names, ...GROUP_MENTIONS.map(group => group.slice(1))])]
        .filter(Boolean)
        .sort((a, b) => b.length - a.length);
    const pattern = new RegExp(
        `(?<![^\\s([{])@(?:${listed.map(escapeRegExp).join('|')})(?!${MENTION_TOKEN_SOURCE})`,
        'gu'
    );
    const candidates: TextNode[] = [];
    for (const { node } of $dfs()) {
        if (!$isTextNode(node) || !node.isSimpleText() || node.hasFormat('code')) continue;
        if ($isCodeNode(node.getParent())) continue;
        candidates.push(node);
    }
    for (const node of candidates) {
        const ranges = [...node.getTextContent().matchAll(pattern)].map(match => [
            match.index,
            match.index + match[0].length,
        ]);
        if (ranges.length === 0) continue;
        const size = node.getTextContentSize();
        const cuts = [...new Set(ranges.flat())].filter(at => at > 0 && at < size);
        const parts = cuts.length > 0 ? node.splitText(...cuts) : [node];
        const bounds = [0, ...cuts, size];
        parts.forEach((part, index) => {
            const isMention = ranges.some(([start, end]) => start === bounds[index] && end === bounds[index + 1]);
            if (isMention) part.replace($createMentionNode(part.getTextContent()).setFormat(part.getFormat()));
        });
    }
};

export const $importWireMarkdown = (wire: string, mentionNames?: readonly string[]): void => {
    $importComposerMarkdown(wire, WIRE_TRANSFORMERS);
    if (mentionNames) $restoreMentions(mentionNames);
};

export const $collectMention = (): ChatMentionBody | undefined => {
    const userIds = new Set<string>();
    let all = false;
    for (const { node } of $dfs()) {
        if (!$isMentionNode(node)) continue;
        const userId = node.getUserId();
        if (userId) userIds.add(userId);
        if (node.isEveryone()) all = true;
    }
    if (userIds.size === 0 && !all) return undefined;
    return { ...(userIds.size > 0 ? { userIds: [...userIds] } : {}), ...(all ? { all: true } : {}) };
};

export { $hasMessageText };

export const $exportWireMarkdown = (): string => $exportComposerMarkdown(WIRE_TRANSFORMERS);

export const $exportMessage = (): string => ($hasMessageText() ? $exportWireMarkdown().trim() : '');
