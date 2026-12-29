const comparable = (text: string): string => text.normalize('NFC').toLocaleLowerCase().replace(/\s+/g, '');

export const isBlankMiniAppQuery = (query: string): boolean => comparable(query) === '';

export const matchesMiniAppName = (name: string, query: string): boolean =>
    comparable(name).includes(comparable(query));
