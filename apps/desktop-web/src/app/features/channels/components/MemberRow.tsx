import { useTranslation } from 'react-i18next';

import { recordAvatar } from '@chatic/runtime-react';

import { MoreHorizontal } from 'lucide-react';

import {
    cn,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@chatic/design-system-primitives';

import type { ChannelMember } from '../hooks';
import { UserProfilePopover, displayName, useDisplayProfile, RecordAvatar } from '../../../shared';

interface MemberRowProps {
    member: ChannelMember;
    isMe: boolean;
    canKick: boolean;
    onKick: (userId: string) => void;
}

export const MemberRow = ({ member, isMe, canKick, onKick }: MemberRowProps) => {
    const { t } = useTranslation();
    const { name, avatar } = useDisplayProfile(member.id, displayName(member), recordAvatar(member));
    const initial = name.charAt(0).toUpperCase() || '?';
    const showKebab = canKick && !isMe;

    return (
        <div className="group flex min-h-9 items-center gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-accent">
            <UserProfilePopover
                userId={member.id}
                fallbackName={name}
                fallbackAvatar={avatar}
                isOwner={member.isOwner}
                isMe={isMe}
            >
                <button
                    type="button"
                    className="focus-ring flex min-w-0 flex-1 items-center gap-2 rounded-md text-left"
                >
                    <RecordAvatar
                        avatar={avatar}
                        alt={name}
                        className="size-8 shrink-0"
                        fallbackClassName="text-micro font-semibold"
                        colorSeed={member.id || name}
                    >
                        {initial}
                    </RecordAvatar>
                    <span className="flex-1 truncate text-callout text-foreground">{name}</span>
                </button>
            </UserProfilePopover>
            {member.isOwner && (
                <span className="rounded bg-badge-member/15 px-1.5 py-0.5 text-overline text-primary-ink">
                    {t('channels.members.owner')}
                </span>
            )}
            {isMe && (
                <span className="rounded bg-accent px-1.5 py-0.5 text-overline text-accent-foreground">
                    {t('channels.members.me')}
                </span>
            )}
            {showKebab && (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button
                            type="button"
                            aria-label={t('channels.members.remove')}
                            className="focus-ring flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground opacity-100 transition-[color,background-color,opacity] hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100 aria-expanded:opacity-100 [@media(hover:hover)]:opacity-40 [@media(hover:hover)]:group-hover:opacity-100"
                        >
                            <MoreHorizontal size={16} />
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem
                            onClick={() => onKick(member.id)}
                            className={cn('cursor-pointer text-destructive focus:text-destructive')}
                        >
                            {t('channels.members.remove')}
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
        </div>
    );
};
