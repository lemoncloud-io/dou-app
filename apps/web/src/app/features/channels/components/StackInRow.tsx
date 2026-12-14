import { useRef, useState, type HTMLAttributes } from 'react';

import { useStackIn } from '../hooks/useStackIn';

type StackInRowProps = HTMLAttributes<HTMLDivElement> & {
    enter: boolean;
    'data-chat-no'?: number;
};

export const StackInRow = ({ enter, children, ...rest }: StackInRowProps) => {
    const rowRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const [wrapped] = useState(enter);
    useStackIn(rowRef, contentRef, enter);
    return (
        <div ref={rowRef} {...rest}>
            {wrapped ? <div ref={contentRef}>{children}</div> : children}
        </div>
    );
};
