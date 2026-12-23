export const isSharePath = (target: string): boolean => /^\/share\/?(\?|#|$)/.test(target);

export const searchOfPath = (target: string): string => {
    const query = target.indexOf('?');
    if (query < 0) return '';
    const hash = target.indexOf('#', query);
    return target.slice(query, hash < 0 ? undefined : hash);
};
