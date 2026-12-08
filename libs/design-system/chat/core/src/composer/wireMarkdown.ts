import { $convertFromMarkdownString, $convertToMarkdownString, type Transformer } from '@lexical/markdown';
import { $dfs } from '@lexical/utils';
import { $getRoot, $isTextNode } from 'lexical';

import { normalizeListIndent } from '@chatic/data-model';

import { COMPOSER_TRANSFORMERS } from './composerMarkdown';

const FENCE = /^[ \t]*```/;

const mapPlainRuns = (text: string, fn: (run: string) => string): string => {
    const out: string[] = [];
    let plain: string[] = [];
    let inFence = false;
    const flush = () => {
        if (plain.length > 0) out.push(fn(plain.join('\n')));
        plain = [];
    };
    for (const line of text.split('\n')) {
        if (FENCE.test(line)) {
            if (!inFence) flush();
            inFence = !inFence;
            out.push(line);
        } else if (inFence) out.push(line);
        else plain.push(line);
    }
    flush();
    return out.join('\n');
};

const mapOutsideFences = (text: string, fn: (line: string) => string): string =>
    mapPlainRuns(text, run => run.split('\n').map(fn).join('\n'));

const ESCAPED_BY_EXPORT = '*_`~';

const stripExportEscapes = (line: string): string => {
    let out = '';
    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        const next = line[i + 1];
        if (char === '\\' && next !== undefined && ESCAPED_BY_EXPORT.includes(next)) {
            out += next;
            i++;
        } else if (char === '`') {
            const close = line.indexOf('`', i + 1);
            const end = close === -1 ? line.length : close + 1;
            out += line.slice(i, end);
            i = end - 1;
        } else {
            out += char;
        }
    }
    return out;
};

const PLACEHOLDER_CANDIDATES = Array.from({ length: 16 }, (_, i) => String.fromCharCode(0xe000 + i));

export const $importComposerMarkdown = (wire: string, transformers: Transformer[] = COMPOSER_TRANSFORMERS): void => {
    const [backslash, ampersand] = PLACEHOLDER_CANDIDATES.filter(char => !wire.includes(char));
    if (backslash === undefined || ampersand === undefined) {
        throw new Error('wire string uses every placeholder character');
    }
    const guarded = mapPlainRuns(wire, normalizeListIndent).replace(/\\/g, backslash).replace(/&#/g, `${ampersand}#`);
    $convertFromMarkdownString(guarded, transformers, undefined, true);
    for (const { node } of $dfs()) {
        if (!$isTextNode(node)) continue;
        const text = node.getTextContent();
        if (text.includes(backslash) || text.includes(ampersand)) {
            node.setTextContent(text.split(backslash).join('\\').split(ampersand).join('&'));
        }
    }
};

export const $exportComposerMarkdown = (transformers: Transformer[] = COMPOSER_TRANSFORMERS): string =>
    mapOutsideFences($convertToMarkdownString(transformers, undefined, true), stripExportEscapes);

export const $hasMessageText = (): boolean => $getRoot().getTextContent().trim().length > 0;

export const $exportComposerMessage = (transformers: Transformer[] = COMPOSER_TRANSFORMERS): string =>
    $hasMessageText() ? $exportComposerMarkdown(transformers).trim() : '';
