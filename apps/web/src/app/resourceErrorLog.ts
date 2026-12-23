import { logger } from '@chatic/logger';

const RESOURCE_TAGS = new Set(['img', 'script', 'link', 'audio', 'video', 'source']);

export const logResourceError = (event: Event): void => {
    const target = event.target as Element | null;
    if (!target || !('tagName' in target)) return;
    const tagName = target.tagName?.toLowerCase();
    if (!tagName || !RESOURCE_TAGS.has(tagName)) return;
    const url = (target as HTMLImageElement).src || (target as HTMLLinkElement).href || '(unknown url)';
    const message = `[resource-error] Resource load failed: <${tagName}> ${url}`;
    if (tagName === 'img') logger.warn('GLOBAL', message);
    else logger.error('GLOBAL', message);
};
