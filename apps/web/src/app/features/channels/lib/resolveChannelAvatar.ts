import { firstAvatar, NO_AVATAR, recordAvatar, type AvatarRef, type DomainChannel } from '@chatic/runtime-react';

export type ChannelAvatarGlyph = 'user' | 'group';

export interface ResolvedChannelAvatar {
    avatar: AvatarRef;
    glyph: ChannelAvatarGlyph;
}

export interface ResolveChannelAvatarInput {
    channel: Pick<DomainChannel, 'stereo'> & Partial<Pick<DomainChannel, 'cid' | 'uploadId' | 'thumbnail'>>;
    myAvatar?: AvatarRef;
    peerAvatar?: AvatarRef;
}

export const resolveChannelAvatar = ({
    channel,
    myAvatar,
    peerAvatar,
}: ResolveChannelAvatarInput): ResolvedChannelAvatar => {
    if (channel.stereo === 'self') return { avatar: firstAvatar(recordAvatar(channel), myAvatar), glyph: 'user' };
    if (channel.stereo === 'dm') return { avatar: peerAvatar ?? NO_AVATAR, glyph: 'user' };
    return { avatar: recordAvatar(channel), glyph: 'group' };
};
