import { defineDebugStrings } from '../define';

const en = {
    title: 'Quick invite',
    subtitle:
        'Issues an invite to a fictional number (+1 202-555-01xx) in one tap: a DoU Home 1:1 invite, or an invite into the open cloud. No SMS is sent; copy the link instead.',
    toggleLabel: 'Quick invite',
    toggleHint: 'Also adds a one-tap 1:1 button to the contact invite screen.',
    offNotice: 'Turn it on to issue invites from here.',
    locked: 'Locked on this build. Unlock the config overrides (debug code) to change it.',
    modeLabel: 'Invite kind',
    modes: {
        relay: { label: 'DoU Home 1:1', hint: 'Relay invite, opens a 1:1 room' },
        cloud: { label: 'Cloud', hint: 'Into the open cloud: its place or a room' },
    },
    cloud: {
        notInCloud: 'Switch to a cloud first. DoU Home is open now.',
        targetLabel: 'Invite into',
        placeTarget: 'This place (no room)',
        roomTarget: (name: string) => `Room: ${name}`,
        targetHint: "Filed under the session's place. Only the place owner can issue.",
        forbidden: 'The server refused (403): only the owner of this place can invite.',
        placeChanged: 'The session is on another place right now, so nothing was issued. Try again.',
        permanentMember: 'Each issue adds a member to this place who cannot be removed.',
    },
    verifyNeeded: 'Only a signed-in account with a verified number can issue a 1:1 invite.',
    verifyStart: 'Verify a number',
    issue: 'Issue an invite',
    issuing: 'Issuing…',
    forbidden: 'The server refused (403): verify a number first.',
    exhausted: 'Every fictional number already has a live invite. Cancel some first.',
    failed: (message: string) => `Failed: ${message}`,
    acceptHint: 'To accept, verify this number on the other device.',
    labels: {
        kind: 'Kind',
        target: 'Into',
        phone: 'Number',
        name: 'Name',
        code: 'Code',
        link: 'Link',
        expires: 'Expires',
    },
};

const ko: typeof en = {
    title: '초대장 바로 만들기',
    subtitle:
        '가상 번호(+1 202-555-01xx)로 초대장을 한 번에 발급합니다. 두유홈 1:1 초대 또는 지금 열린 클라우드로의 초대. 문자는 보내지 않으니 링크를 복사해 쓰세요.',
    toggleLabel: '초대장 바로 만들기',
    toggleHint: '켜면 연락처 초대 화면에도 1:1 바로 발급 버튼이 생깁니다.',
    offNotice: '켜야 여기서 발급할 수 있습니다.',
    locked: '이 빌드에서는 잠겨 있습니다. 설정 잠금(디버그 코드)을 풀어야 바꿀 수 있습니다.',
    modeLabel: '초대 종류',
    modes: {
        relay: { label: '두유홈 1:1', hint: '릴레이 초대, 1:1 방이 열림' },
        cloud: { label: '클라우드', hint: '지금 열린 클라우드의 장소나 방으로' },
    },
    cloud: {
        notInCloud: '먼저 클라우드로 전환하세요. 지금은 두유홈입니다.',
        targetLabel: '초대할 곳',
        placeTarget: '이 장소 (방 없이)',
        roomTarget: (name: string) => `방: ${name}`,
        targetHint: '세션의 장소로 발급됩니다. 장소 주인만 발급할 수 있습니다.',
        forbidden: '서버가 거절했습니다 (403): 이 장소의 주인만 초대할 수 있습니다.',
        placeChanged: '세션이 지금 다른 장소에 있어 발급하지 않았습니다. 다시 시도하세요.',
        permanentMember: '발급할 때마다 지울 수 없는 멤버가 이 장소에 추가됩니다.',
    },
    verifyNeeded: '번호 인증된 계정만 1:1 초대장을 만들 수 있습니다.',
    verifyStart: '번호 인증하기',
    issue: '초대장 만들기',
    issuing: '발급 중…',
    forbidden: '서버가 거절했습니다 (403): 먼저 번호를 인증하세요.',
    exhausted: '가상 번호 전부에 대기 중인 초대장이 있습니다. 몇 개를 먼저 취소하세요.',
    failed: (message: string) => `실패: ${message}`,
    acceptHint: '받는 쪽 기기에서 이 번호로 인증하면 수락할 수 있습니다.',
    labels: {
        kind: '종류',
        target: '초대한 곳',
        phone: '번호',
        name: '이름',
        code: '코드',
        link: '링크',
        expires: '만료',
    },
};

export const useQuickInviteScreenStrings = defineDebugStrings({ ko, en });
