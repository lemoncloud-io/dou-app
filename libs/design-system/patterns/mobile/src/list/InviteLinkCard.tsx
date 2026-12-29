import { cn } from '@chatic/design-system-primitives';

import { ProfileAvatar } from '@chatic/design-system-components-mobile';

export interface InviteLinkCardProps {
    name: string;
    url: string;
    avatarSrc?: string;
    onCopy?: () => void;
    copyLabel?: string;
    className?: string;
}

export const InviteLinkCard = ({
    name,
    url,
    avatarSrc,
    onCopy,
    copyLabel = 'Copy link',
    className,
}: InviteLinkCardProps) => {
    return (
        <div className={cn('flex items-center gap-3 rounded-2xl bg-muted px-4 py-3', className)}>
            <ProfileAvatar src={avatarSrc} size={44} glyph="group" />
            <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body font-semibold tracking-[-0.32px] text-foreground">{name}</span>
                <span className="truncate text-footnote font-medium tracking-[-0.28px] text-muted-foreground">
                    {url}
                </span>
            </div>
            <button
                type="button"
                onClick={onCopy}
                className="shrink-0 whitespace-nowrap text-footnote font-medium tracking-[-0.14px] text-link underline"
            >
                {copyLabel}
            </button>
        </div>
    );
};
