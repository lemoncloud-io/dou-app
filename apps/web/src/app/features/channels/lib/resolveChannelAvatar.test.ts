import { avatarOf } from '@chatic/runtime-react';

import { resolveChannelAvatar } from './resolveChannelAvatar';

const call = (stereo: string, thumbnail?: string, extra: { mine?: string; peer?: string } = {}) =>
    resolveChannelAvatar({
        channel: { stereo, thumbnail } as never,
        myAvatar: avatarOf({ legacy: extra.mine }),
        peerAvatar: avatarOf({ legacy: extra.peer }),
    });

const inline = (src: string) => ({ kind: 'inline', src });
const none = { kind: 'none' };

describe('resolveChannelAvatar', () => {
    it('self 방은 내 플레이스 프로필 사진 + 1인 글리프를 쓴다', () => {
        expect(call('self', undefined, { mine: 'me.png' })).toEqual({ avatar: inline('me.png'), glyph: 'user' });
    });

    it("uses a self chat's own photo once one is set", () => {
        expect(call('self', 'room.png', { mine: 'me.png' })).toEqual({ avatar: inline('room.png'), glyph: 'user' });
        expect(call('self', 'room.png').avatar).toEqual(inline('room.png'));
    });

    it("falls back to my photo when the self chat's own photo is blank", () => {
        expect(call('self', '   ', { mine: 'me.png' }).avatar).toEqual(inline('me.png'));
    });

    it('dm 방은 상대 프로필 사진 + 1인 글리프를 쓰고 channel.thumbnail을 무시한다', () => {
        expect(call('dm', 'room.png', { peer: 'peer.png', mine: 'me.png' })).toEqual({
            avatar: inline('peer.png'),
            glyph: 'user',
        });
        expect(call('dm', 'room.png').avatar).toEqual(none);
    });

    it('그룹 방은 channel.thumbnail + 2인 글리프를 쓴다 (내 사진·상대 사진에 영향받지 않는다)', () => {
        expect(call('group', 'room.png', { mine: 'me.png', peer: 'peer.png' })).toEqual({
            avatar: inline('room.png'),
            glyph: 'group',
        });
    });

    it('사진이 없으면 아바타가 비고, 글리프로 placeholder를 그리게 한다', () => {
        expect(call('group')).toEqual({ avatar: none, glyph: 'group' });
        expect(call('self')).toEqual({ avatar: none, glyph: 'user' });
        expect(call('dm')).toEqual({ avatar: none, glyph: 'user' });
    });

    it('공백뿐인 값은 사진으로 보지 않는다', () => {
        expect(call('self', undefined, { mine: '   ' }).avatar).toEqual(none);
        expect(call('dm', undefined, { peer: ' ' }).avatar).toEqual(none);
        expect(call('group', '  ').avatar).toEqual(none);
    });

    it('stereo를 모르는(빈) 채널은 그룹으로 취급한다 — 로딩 중 기본값', () => {
        expect(resolveChannelAvatar({ channel: {} as never })).toEqual({ avatar: none, glyph: 'group' });
    });
});
