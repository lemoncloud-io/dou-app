export interface RoomSendTurn {
    ahead: Promise<void>;
    release: () => void;
}

const tails = new Map<string, Promise<void>>();

export const roomSendKey = (cid: string, channelId: string, parentId?: string | null): string =>
    `${cid}|${channelId}|${parentId ?? ''}`;

export const takeRoomSendTurn = (key: string): RoomSendTurn => {
    const ahead = tails.get(key) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const own = new Promise<void>(resolve => (release = resolve));
    const tail = ahead.then(() => own);
    tails.set(key, tail);
    void tail.then(() => {
        if (tails.get(key) === tail) tails.delete(key);
    });
    return { ahead, release };
};

export const pendingRoomSendTurns = (): number => tails.size;

let lastStamp = 0;
let sequence = 0;

export const nextSendStamp = (): { at: number; ref: string } => {
    const at = Math.max(Date.now(), lastStamp + 1);
    lastStamp = at;
    sequence = (sequence + 1) % 1_000_000;
    return { at, ref: `${at}-${sequence.toString(36)}-${Math.random().toString(36).slice(2, 6)}` };
};
