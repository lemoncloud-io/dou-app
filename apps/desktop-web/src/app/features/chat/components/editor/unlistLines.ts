import {
    $createListItemNode,
    $createListNode,
    $isListItemNode,
    $isListNode,
    type ListItemNode,
    type ListNode,
} from '@lexical/list';
import { $dfs, $findMatchingParent } from '@lexical/utils';
import { $createParagraphNode, $getSelection, $isRangeSelection, type LexicalNode, type RangeSelection } from 'lexical';

const $isLine = (node: LexicalNode | null): node is ListItemNode =>
    $isListItemNode(node) && !$isListNode(node.getFirstChild());

const $lineOf = (node: LexicalNode): ListItemNode | null => {
    const item = $findMatchingParent(node, $isListItemNode);
    return $isLine(item) ? item : null;
};

const $selectedLines = (selection: RangeSelection): ListItemNode[] => {
    const [start, end] = selection.isBackward()
        ? [selection.focus, selection.anchor]
        : [selection.anchor, selection.focus];
    const lines = new Map<string, ListItemNode>();
    for (const node of [start.getNode(), ...selection.getNodes(), end.getNode()]) {
        const line = $lineOf(node);
        if (line) lines.set(line.getKey(), line);
    }
    const last = $lineOf(end.getNode());
    const endsAtLineStart =
        end.offset === 0 && (end.getNode().is(last) || end.getNode().is(last?.getFirstDescendant() ?? null));
    if (last && endsAtLineStart && !last.is($lineOf(start.getNode()))) lines.delete(last.getKey());
    return [...lines.values()];
};

const $liftOrphanedLines = (first: ListNode): void => {
    const lists: ListNode[] = [];
    const lines: { line: ListItemNode; source: ListNode; depth: number }[] = [];
    let base = Infinity;
    for (let list: LexicalNode | null = first; base > 0 && $isListNode(list); list = list.getNextSibling()) {
        lists.push(list);
        for (const { node } of $dfs(list)) {
            const source = node.getParent();
            if (!$isLine(node) || !$isListNode(source)) continue;
            base = Math.min(base, node.getIndent());
            lines.push({ line: node, source, depth: node.getIndent() - base });
        }
    }
    if (lines.every(({ line, depth }) => line.getIndent() === depth)) return;

    const open: ListNode[] = [];
    for (const { line, source, depth } of lines) {
        open.length = Math.min(open.length, depth + 1);
        if (open[depth]?.getListType() !== source.getListType()) open.length = Math.min(open.length, depth);
        while (open.length <= depth) {
            const list = $createListNode(source.getListType(), source.getStart());
            const parent = open.at(-1);
            if (parent) parent.append($createListItemNode().append(list));
            else first.insertBefore(list);
            open.push(list);
        }
        open[depth].append(line);
    }
    for (const list of lists) list.remove();
};

export const $unlistSelectedLines = (): void => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return;
    const paragraphs = $selectedLines(selection).map(line => line.replace($createParagraphNode(), true));
    for (const paragraph of paragraphs) {
        const next = paragraph.getNextSibling();
        if ($isListNode(next)) $liftOrphanedLines(next);
    }
};
