export type ShareHandoffReason = 'partial' | 'auth' | 'video';

export interface ShareHandoff {
    id: string | null;
    reason: ShareHandoffReason | null;
    to: string[];
    sent: string[];
}

const REASONS: readonly ShareHandoffReason[] = ['partial', 'auth', 'video'];
const ROOM_ID = /^[A-Za-z0-9_.:-]{1,128}$/;
const ROOM_LIST_MAX = 10;

const roomIds = (value: string | null): string[] =>
    Array.from(
        new Set(
            (value ?? '')
                .split(',')
                .map(part => part.trim())
                .filter(part => ROOM_ID.test(part))
        )
    ).slice(0, ROOM_LIST_MAX);

export const readShareHandoff = (search: string): ShareHandoff => {
    const params = new URLSearchParams(search);
    const why = params.get('why');
    const sent = roomIds(params.get('sent'));
    return {
        id: params.get('id') || null,
        reason: REASONS.find(reason => reason === why) ?? null,
        to: roomIds(params.get('to')).filter(room => !sent.includes(room)),
        sent,
    };
};
