const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GENERATED = /^(?:user[_-]?\d{2,}|\*{2,}\d{2,})$/i;

type Text = string | null | undefined;

export const chosenName = (value: Text, userId?: Text): string | undefined => {
    const name = value?.trim();
    if (!name || name === userId || UUID.test(name) || GENERATED.test(name)) return undefined;
    return name;
};

export const peerIdOf = (memberIds: readonly string[] | null | undefined, me: string): string | undefined =>
    me ? memberIds?.find(id => !!id && id !== me) : undefined;

export interface OwnedRoom {
    stereo?: string | null;
    ownerId?: string | null;
}

export interface MemberJoin {
    userId?: string | null;
    stereo?: string | null;
}

export const isRoomOwner = (room: OwnedRoom, join: MemberJoin | undefined, userId: string): boolean => {
    if (room.stereo === 'dm' || room.stereo === 'self') return false;
    if (join?.stereo != null) return join.stereo === 'owner';
    return !!room.ownerId && room.ownerId === userId;
};
