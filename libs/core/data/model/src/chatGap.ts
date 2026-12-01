export interface ChatGap {
    olderNo: number;
    newerNo: number;
    missing: number;
}

export type ChatGapSide = 'newer' | 'older';

export const chatGapKey = (gap: Pick<ChatGap, 'olderNo' | 'newerNo'>): string => `${gap.olderNo}-${gap.newerNo}`;
