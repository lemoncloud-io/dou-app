export type PickImageError = 'tooLarge' | 'unreadable';

export const pickImageErrorKey = (error: PickImageError, sizeErrorKey: string): string =>
    error === 'tooLarge' ? sizeErrorKey : 'photoSheet.readError';
