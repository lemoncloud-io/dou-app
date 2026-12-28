import { DefaultAvatar, ImageAvatar } from '@chatic/design-system-components-mobile';
import { runtime, type AvatarRef } from '@chatic/runtime-react';

export interface RecordAvatarProps {
    avatar: AvatarRef | null | undefined;
    size: number;
    alt?: string;
    variant?: 'user' | 'group';
    className?: string;
    defaultClassName?: string;
}

export const RecordAvatar = ({
    avatar,
    size,
    alt = '',
    variant,
    className,
    defaultClassName = className,
}: RecordAvatarProps) => (
    <runtime.avatar.AvatarSource avatar={avatar}>
        {src =>
            src ? (
                <ImageAvatar src={src} alt={alt} size={size} className={className} />
            ) : (
                <DefaultAvatar size={size} variant={variant} className={defaultClassName} />
            )
        }
    </runtime.avatar.AvatarSource>
);
