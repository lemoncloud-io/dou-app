import { AVATAR_IMAGE, prepareImage } from '@chatic/host-web-browser';
import type { runtime } from '@chatic/runtime-react';

export type PickedAvatar = runtime.avatar.PickedAvatar<File>;
export type AvatarChange = runtime.avatar.AvatarChange<File>;

export const prepareAvatar = async (source: File): Promise<PickedAvatar> => {
    const { avatar, file } = await prepareImage(source, AVATAR_IMAGE);
    if (!avatar || !file) throw new Error('Failed to prepare avatar image');
    return { file: file.file, dataUrl: avatar };
};
