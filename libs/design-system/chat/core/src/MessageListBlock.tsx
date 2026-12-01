import type { ReactNode } from 'react';

import { cn } from '@chatic/design-system-primitives';

import { MSG_LIST_CLASS, MSG_LIST_ITEM_CLASS, MSG_LIST_MARKER_CLASS } from './messageClasses';

export interface MessageListTree<T> {
    kind: 'bullet' | 'number';
    items: { marker: string; value: T; children: MessageListTree<T>[] }[];
}

interface MessageListBlockProps<T> {
    lists: MessageListTree<T>[];
    renderItem: (value: T, key: string) => ReactNode;
    keyBase: string;
    nested?: boolean;
}

export const MessageListBlock = <T,>({ lists, renderItem, keyBase, nested = false }: MessageListBlockProps<T>) =>
    lists.map((list, listIndex) => {
        const listKey = `${keyBase}-${listIndex}`;
        return (
            <span key={listKey} role="list" className={cn(MSG_LIST_CLASS, nested && 'col-start-2')}>
                {list.items.map((item, itemIndex) => {
                    const itemKey = `${listKey}-${itemIndex}`;
                    return (
                        <span key={itemKey} role="listitem" className={MSG_LIST_ITEM_CLASS}>
                            <span aria-hidden={list.kind === 'bullet' || undefined} className={MSG_LIST_MARKER_CLASS}>
                                {list.kind === 'bullet' ? '•' : item.marker}
                            </span>
                            <span className="min-w-0">{renderItem(item.value, itemKey)}</span>
                            <MessageListBlock lists={item.children} renderItem={renderItem} keyBase={itemKey} nested />
                        </span>
                    );
                })}
            </span>
        );
    });
