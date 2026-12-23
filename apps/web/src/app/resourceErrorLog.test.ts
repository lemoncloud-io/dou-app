import { logger } from '@chatic/logger';

import { logResourceError } from './resourceErrorLog';

jest.mock('@chatic/logger', () => ({
    logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const failToLoad = (tagName: string, attributes: Record<string, string> = {}) => {
    const element = document.createElement(tagName);
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
    document.body.append(element);
    element.dispatchEvent(new Event('error', { bubbles: false }));
    element.remove();
};

describe('logResourceError', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        window.addEventListener('error', logResourceError, true);
    });

    afterEach(() => window.removeEventListener('error', logResourceError, true));

    it('logs a failed image at warn', () => {
        failToLoad('img', { src: 'https://cdn.test/a.png' });

        expect(logger.warn).toHaveBeenCalledWith(
            'GLOBAL',
            '[resource-error] Resource load failed: <img> https://cdn.test/a.png'
        );
        expect(logger.error).not.toHaveBeenCalled();
    });

    it.each(['script', 'link', 'audio', 'video', 'source'])('logs a failed <%s> at error', tagName => {
        failToLoad(tagName);

        expect(logger.error).toHaveBeenCalledWith(
            'GLOBAL',
            `[resource-error] Resource load failed: <${tagName}> (unknown url)`
        );
        expect(logger.warn).not.toHaveBeenCalled();
    });

    it('ignores an error event from anything else', () => {
        failToLoad('div');
        window.dispatchEvent(new Event('error'));

        expect(logger.warn).not.toHaveBeenCalled();
        expect(logger.error).not.toHaveBeenCalled();
    });
});
