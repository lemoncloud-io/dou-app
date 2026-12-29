import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';

export interface LinkPreviewCardProps {
    url: string;
    title: string;
    description?: string;
    imageUrl?: string;
    siteName?: string;
    onPress?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
    className?: string;
}

export const LinkPreviewCard = ({
    url,
    title,
    description,
    imageUrl,
    siteName,
    onPress,
    className,
}: LinkPreviewCardProps) => {
    const [imageFailed, setImageFailed] = React.useState(false);
    const showImage = !!imageUrl && !imageFailed;

    return (
        <a
            href={url}
            target="_blank"
            rel="noreferrer noopener"
            onClick={onPress}
            className={cn(
                'flex max-w-full items-stretch gap-2.5 overflow-hidden rounded-tile border border-border bg-card p-2.5 no-underline',
                className
            )}
        >
            <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
                {siteName && (
                    <span className="truncate text-tiny font-medium tracking-[-0.12px] text-muted-foreground">
                        {siteName}
                    </span>
                )}
                <span className="truncate text-footnote font-semibold tracking-[-0.28px] text-foreground">{title}</span>
                {description && (
                    <span className="line-clamp-2 text-tiny leading-[1.4] tracking-[-0.12px] text-muted-foreground">
                        {description}
                    </span>
                )}
            </span>
            {showImage && (
                <img
                    src={imageUrl}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => setImageFailed(true)}
                    className="size-14 shrink-0 rounded-lg bg-muted object-cover"
                />
            )}
        </a>
    );
};
