import type { ReactNode } from 'react';

import { runtime, type AvatarRef } from '@chatic/runtime-react';
import { cn, Avatar, AvatarFallback, AvatarImage } from '@chatic/design-system-primitives';

import { avatarStyle } from '../utils/avatarColor';

interface RecordAvatarProps {
    avatar: AvatarRef | null | undefined;
    alt?: string;
    className?: string;
    imageClassName?: string;
    fallbackClassName?: string;
    colorSeed?: string;
    children: ReactNode;
}

export const RecordAvatar = ({
    avatar,
    alt = '',
    className,
    imageClassName,
    fallbackClassName,
    colorSeed,
    children,
}: RecordAvatarProps) => (
    <runtime.avatar.AvatarSource avatar={avatar}>
        {(src, reject) => (
            <Avatar className={className}>
                {src && (
                    <AvatarImage
                        src={src}
                        alt={alt}
                        className={cn(imageClassName)}
                        onLoadingStatusChange={status => status === 'error' && reject()}
                    />
                )}
                <AvatarFallback
                    className={fallbackClassName}
                    style={colorSeed === undefined ? undefined : avatarStyle(colorSeed)}
                >
                    {children}
                </AvatarFallback>
            </Avatar>
        )}
    </runtime.avatar.AvatarSource>
);
