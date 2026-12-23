import { defineDebugStrings } from '../define';

const en = {
    unreadable: 'The progress marks cannot be read right now.',
    off: 'Backfill is off (sync.backfill.chat.enabled).',
    usage: (used: number, limit: number) => `Server pages today: ${used} / ${limit}`,
    empty: 'No room with messages in this cloud.',
    columns: { room: 'Room', confirmed: 'Confirmed', target: 'Target', state: 'State' },
    done: 'Done',
    open: 'To do',
};

const ko: typeof en = {
    unreadable: '지금은 진행 표시를 읽을 수 없습니다.',
    off: '백필이 꺼져 있습니다 (sync.backfill.chat.enabled).',
    usage: (used, limit) => `오늘 받은 서버 페이지: ${used} / ${limit}`,
    empty: '이 클라우드에 메시지가 있는 방이 없습니다.',
    columns: { room: '방', confirmed: '확인 구간', target: '목표 구간', state: '상태' },
    done: '완료',
    open: '남음',
};

export const useBackfillStrings = defineDebugStrings({ ko, en });
