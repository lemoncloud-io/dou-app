import { useRef, useState, type HTMLAttributes } from 'react';

import { useNewestRowHeight } from '../hooks/useNewestRowHeight';
import { useStackIn } from '../hooks/useStackIn';

type StackInRowProps = HTMLAttributes<HTMLDivElement> & {
    enter: boolean;
    newest?: boolean;
    'data-chat-no'?: number;
};

export const StackInRow = ({ enter, newest = false, children, ...rest }: StackInRowProps) => {
    const rowRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const [wrapped] = useState(enter);
    useStackIn(rowRef, contentRef, enter);
    useNewestRowHeight(rowRef, newest);
    return (
        <div ref={rowRef} {...rest}>
            {wrapped ? <div ref={contentRef}>{children}</div> : children}
        </div>
    );
};
