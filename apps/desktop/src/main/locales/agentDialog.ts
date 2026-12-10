import type { AgentLanguage, AgentSettings, AgentTarget } from '@chatic/host-desktop';

export interface ConfirmText {
    title: string;
    message: string;
    detail: string;
    allow: string;
    cancel: string;
}

const TEXT = {
    en: {
        wideningTitle: 'Allow more access?',
        wideningMessage: 'Claude will get more access to DoU.',
        now: 'Now',
        after: 'After',
        everyRoom: 'every room',
        rooms: (count: number) => `${count} room${count === 1 ? '' : 's'}`,
        reads: 'reads',
        posts: 'posts in',
        limit: (perMinute: number, perHour: number) => `at most ${perMinute} a minute, ${perHour} an hour`,
        allow: 'Allow',
        cancel: 'Cancel',
        refused: 'Not saved: the wider access was not allowed.',
        replaceTitle: 'Replace the other DoU?',
        replaceMessage: (target: string) => `Another DoU profile is connected to ${target} under the same name.`,
        replaceDetail: 'Replacing it connects this app instead. The other profile stops working in that app.',
        replace: 'Replace',
        replaceRefused: 'Not connected: the other DoU stays.',
        deleteAllTitle: 'Delete all activity?',
        deleteAllMessage: 'Every entry of what Claude did in DoU is deleted.',
        deleteAllDetail: 'Messages and rooms in DoU stay. Deleted entries cannot be brought back.',
        deleteAll: 'Delete all',
        deleteOne: 'Delete',
        deleteAllRefused: 'Nothing was deleted.',
        deleteOneTitle: 'Delete this activity entry?',
        deleteOneMessage: 'This entry of what Claude did in DoU is deleted.',
        roomsChange: 'The rooms in the list change.',
        targets: { 'claude-code': 'Claude Code', 'claude-desktop': 'Claude Desktop', codex: 'Codex' },
        tiers: { off: 'off', read: 'read only', write: 'read and post', full: 'everything' },
    },
    ko: {
        wideningTitle: '권한을 넓힐까요?',
        wideningMessage: 'Claude 가 DoU 에서 할 수 있는 일이 넓어져요.',
        now: '지금',
        after: '바꾼 뒤',
        everyRoom: '모든 방',
        rooms: (count: number) => `방 ${count}개`,
        reads: '읽기',
        posts: '올리기',
        limit: (perMinute: number, perHour: number) => `1분에 ${perMinute}번, 1시간에 ${perHour}번까지`,
        allow: '허용',
        cancel: '취소',
        refused: '더 넓은 권한을 허용하지 않아 저장하지 않았어요.',
        replaceTitle: '다른 DoU 를 바꿀까요?',
        replaceMessage: (target: string) => `같은 이름으로 다른 DoU 프로필이 ${target}에 연결되어 있어요.`,
        replaceDetail: '바꾸면 이 앱이 대신 연결돼요. 다른 프로필은 그 앱에서 더 이상 동작하지 않아요.',
        replace: '바꾸기',
        replaceRefused: '연결하지 않았어요. 다른 DoU 는 그대로예요.',
        deleteAllTitle: '활동을 모두 지울까요?',
        deleteAllMessage: 'Claude 가 DoU 에서 한 일의 기록이 모두 지워져요.',
        deleteAllDetail: 'DoU 의 메시지와 방은 그대로예요. 지운 기록은 되돌릴 수 없어요.',
        deleteAll: '모두 지우기',
        deleteOne: '지우기',
        deleteAllRefused: '아무것도 지우지 않았어요.',
        deleteOneTitle: '이 활동 기록을 지울까요?',
        deleteOneMessage: 'Claude 가 DoU 에서 한 일의 이 기록이 지워져요.',
        roomsChange: '목록의 방이 바뀌어요.',
        targets: { 'claude-code': 'Claude Code', 'claude-desktop': 'Claude 데스크톱', codex: 'Codex' },
        tiers: { off: '끔', read: '읽기만', write: '읽고 올리기', full: '모두' },
    },
} as const;

const roomsText = (language: AgentLanguage, rooms: readonly string[] | undefined): string => {
    const text = TEXT[language];
    if (!rooms || rooms.includes('*')) return text.everyRoom;
    return text.rooms(rooms.length);
};

const describe = (language: AgentLanguage, settings: AgentSettings): string => {
    const text = TEXT[language];
    const parts = [
        text.tiers[settings.tier] ?? settings.tier,
        `${text.reads} ${roomsText(language, settings.allowRooms)}`,
    ];
    if (settings.tier === 'write' || settings.tier === 'full') {
        parts.push(`${text.posts} ${roomsText(language, settings.writeRooms ?? settings.allowRooms)}`);
    }
    parts.push(text.limit(settings.rateLimit.perMinute, settings.rateLimit.perHour));
    return parts.join(' · ');
};

export const wideningText = (language: AgentLanguage, before: AgentSettings, after: AgentSettings): ConfirmText => {
    const text = TEXT[language];
    const now = describe(language, before);
    const next = describe(language, after);
    return {
        title: text.wideningTitle,
        message: text.wideningMessage,
        detail: `${text.now}: ${now}\n${text.after}: ${next}${now === next ? `\n${text.roomsChange}` : ''}`,
        allow: text.allow,
        cancel: text.cancel,
    };
};

export const replaceText = (language: AgentLanguage, target: AgentTarget): ConfirmText => {
    const text = TEXT[language];
    return {
        title: text.replaceTitle,
        message: text.replaceMessage(text.targets[target]),
        detail: text.replaceDetail,
        allow: text.replace,
        cancel: text.cancel,
    };
};

export const deleteText = (language: AgentLanguage, all: boolean): ConfirmText => {
    const text = TEXT[language];
    return {
        title: all ? text.deleteAllTitle : text.deleteOneTitle,
        message: all ? text.deleteAllMessage : text.deleteOneMessage,
        detail: text.deleteAllDetail,
        allow: all ? text.deleteAll : text.deleteOne,
        cancel: text.cancel,
    };
};

export const refusedText = (language: AgentLanguage, what: 'widening' | 'replace' | 'deleteAll'): string => {
    const text = TEXT[language];
    if (what === 'replace') return text.replaceRefused;
    if (what === 'deleteAll') return text.deleteAllRefused;
    return text.refused;
};
