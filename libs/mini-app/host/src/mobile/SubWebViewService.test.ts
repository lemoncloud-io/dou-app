import { SubWebViewService } from './SubWebViewService';
import type { SubWebViewEvent } from './types';

const createLogger = () => ({ warn: jest.fn(), error: jest.fn() }) as any;

const createService = (logger = createLogger()) => {
    let n = 0;
    return new SubWebViewService(logger, () => `view-${++n}`);
};

const record = (service: SubWebViewService) => {
    const events: SubWebViewEvent[] = [];
    service.subscribe(event => events.push(event));
    return events;
};

describe('SubWebViewService', () => {
    describe('open', () => {
        it('records the view and reports it opened', () => {
            const service = createService();
            const events = record(service);

            const result = service.open({ url: 'https://foo.apps.chatic.io/a', title: 'Notice' });

            const view = {
                viewId: 'view-1',
                url: 'https://foo.apps.chatic.io/a',
                title: 'Notice',
                params: {},
                trust: 'reviewed',
            };
            expect(result).toEqual({ ok: true, view });
            expect(service.current()).toEqual(view);
            expect(events).toEqual([{ type: 'opened', view }]);
        });

        it.each([
            ['a missing url', { url: undefined }],
            ['an http url', { url: 'http://app.chatic.io/' }],
            ['a non-string title', { url: 'https://foo.apps.chatic.io/', title: 1 }],
        ])('answers INVALID for %s', (_label, request) => {
            const service = createService();
            expect(service.open(request)).toEqual({ ok: false, code: 'INVALID' });
            expect(service.current()).toBeNull();
        });

        it('keeps the mini app the web named', () => {
            const service = createService();
            const miniApp = { name: 'Lunch', icon: 'https://lunch.example/i.png', mine: true };

            const result = service.open({ url: 'https://lunch.example/', miniApp });

            expect(result).toEqual({ ok: true, view: expect.objectContaining({ miniApp }) });
        });

        it.each([
            ['no name', {}],
            ['a blank name', { name: ' ' }],
            ['a name over 100 characters', { name: 'a'.repeat(101) }],
            ['an icon that is not https', { name: 'Lunch', icon: 'data:image/png;base64,AA' }],
            ['an icon address over 2048 characters', { name: 'Lunch', icon: `https://a.example/${'a'.repeat(2048)}` }],
            ['a mine flag that is not a boolean', { name: 'Lunch', mine: 'yes' }],
            ['a detail flag that is not a boolean', { name: 'Lunch', detail: 1 }],
            ['a favorite flag that is not a boolean', { name: 'Lunch', favorite: 'on' }],
            ['a list', []],
            ['null', null],
        ])('answers INVALID for a mini app with %s', (_label, miniApp) => {
            const service = createService();

            expect(service.open({ url: 'https://lunch.example/', miniApp })).toEqual({ ok: false, code: 'INVALID' });
        });

        it('answers NOT_ALLOWED for a url a sub WebView does not open, and logs it', () => {
            const logger = createLogger();
            const service = createService(logger);
            const events = record(service);

            expect(service.open({ url: 'https://user@evil.example/' })).toEqual({ ok: false, code: 'NOT_ALLOWED' });
            expect(events).toEqual([]);
            expect(logger.warn).toHaveBeenCalledTimes(1);
        });

        it('keeps the params the web passed for the page', () => {
            const service = createService();

            const result = service.open({ url: 'https://foo.apps.chatic.io/a', params: { orderId: 7 } });

            expect(result).toEqual(
                expect.objectContaining({ ok: true, view: expect.objectContaining({ params: { orderId: 7 } }) })
            );
        });

        it.each([
            ['an array', [1]],
            ['a string', 'x'],
            ['over 16 KiB', { s: 'x'.repeat(16 * 1024) }],
        ])('answers INVALID for params that are %s', (_label, params) => {
            expect(createService().open({ url: 'https://foo.apps.chatic.io/a', params })).toEqual({
                ok: false,
                code: 'INVALID',
            });
        });

        it('keeps the app id the web opened the page as', () => {
            const result = createService().open({ url: 'https://foo.apps.chatic.io/', appId: 'quiz' });

            expect(result).toEqual(
                expect.objectContaining({ ok: true, view: expect.objectContaining({ appId: 'quiz' }) })
            );
        });

        it.each([
            ['not a string', 7],
            ['upper case', 'Quiz'],
            ['more than one label', 'a.b'],
            ['empty', ''],
        ])('answers INVALID for an app id that is %s', (_label, appId) => {
            expect(createService().open({ url: 'https://foo.apps.chatic.io/', appId })).toEqual({
                ok: false,
                code: 'INVALID',
            });
        });

        it('answers ALREADY_OPEN while a view is showing, and keeps the first', () => {
            const service = createService();
            service.open({ url: 'https://foo.apps.chatic.io/a' });

            expect(service.open({ url: 'https://foo.apps.chatic.io/b' })).toEqual({ ok: false, code: 'ALREADY_OPEN' });
            expect(service.current()?.url).toBe('https://foo.apps.chatic.io/a');
        });
    });

    describe('close', () => {
        it('clears the view and reports a close the web should hear about', () => {
            const service = createService();
            service.open({ url: 'https://foo.apps.chatic.io/a' });
            const events = record(service);

            expect(service.close('view-1', 'user')).toEqual({ ok: true });
            expect(service.current()).toBeNull();
            expect(events).toEqual([{ type: 'closed', viewId: 'view-1', reason: 'user', notifyHost: true }]);
        });

        it('answers NOT_OPEN, and reports nothing, for a view that is not showing', () => {
            const service = createService();
            service.open({ url: 'https://foo.apps.chatic.io/a' });
            service.close('view-1', 'host');
            const events = record(service);

            expect(service.close('view-1', 'user')).toEqual({ ok: false, code: 'NOT_OPEN' });
            expect(events).toEqual([]);
        });

        it('carries the result a page handed back', () => {
            const service = createService();
            service.open({ url: 'https://foo.apps.chatic.io/a' });
            const events = record(service);

            service.close('view-1', 'page', { done: true });

            expect(events).toEqual([
                { type: 'closed', viewId: 'view-1', reason: 'page', notifyHost: true, result: { done: true } },
            ]);
        });

        it('answers INVALID, and keeps the view, for a result over 16 KiB', () => {
            const service = createService();
            service.open({ url: 'https://foo.apps.chatic.io/a' });
            const events = record(service);

            expect(service.close('view-1', 'page', { s: 'x'.repeat(16 * 1024) })).toEqual({
                ok: false,
                code: 'INVALID',
            });
            expect(service.current()).not.toBeNull();
            expect(events).toEqual([]);
        });

        it('answers INVALID for a missing viewId', () => {
            expect(createService().close(undefined, 'host')).toEqual({ ok: false, code: 'INVALID' });
        });
    });

    describe('resetForNewHost', () => {
        it('dismisses the view without a close for the web', () => {
            const service = createService();
            service.open({ url: 'https://foo.apps.chatic.io/a' });
            const events = record(service);

            service.resetForNewHost();

            expect(service.current()).toBeNull();
            expect(events).toEqual([{ type: 'closed', viewId: 'view-1', reason: 'host', notifyHost: false }]);
        });

        it('does nothing when no view is showing', () => {
            const service = createService();
            const events = record(service);

            service.resetForNewHost();

            expect(events).toEqual([]);
        });
    });

    it('still tells the other listener when one throws', () => {
        const logger = createLogger();
        const service = createService(logger);
        service.subscribe(() => {
            throw new Error('boom');
        });
        const events = record(service);

        service.open({ url: 'https://foo.apps.chatic.io/a' });

        expect(events).toHaveLength(1);
        expect(logger.error).toHaveBeenCalledTimes(1);
    });

    it('stops telling a listener that unsubscribed', () => {
        const service = createService();
        const listener = jest.fn();
        const unsubscribe = service.subscribe(listener);
        unsubscribe();

        service.open({ url: 'https://foo.apps.chatic.io/a' });

        expect(listener).not.toHaveBeenCalled();
    });

    it('reports the menu choice a view closed with', () => {
        const service = createService();
        service.open({ url: 'https://lunch.example/' });
        const events = record(service);

        service.close('view-1', 'user', undefined, 'edit');

        expect(events).toEqual([
            { type: 'closed', viewId: 'view-1', reason: 'user', notifyHost: true, action: 'edit' },
        ]);
    });

    describe('setFavorite', () => {
        const closedAfter = (miniApp: unknown, ...values: boolean[]) => {
            const service = createService();
            service.open({ url: 'https://lunch.example/', miniApp });
            const events = record(service);
            values.forEach(value => service.setFavorite('view-1', value));
            service.close('view-1', 'user');
            return events[0];
        };

        it('reports the last value when it differs from the one the view opened with', () => {
            const lunch = { name: 'Lunch', detail: true, favorite: false };

            expect(closedAfter(lunch, true)).toMatchObject({ favorite: true });
            expect(closedAfter(lunch, true, false)).not.toHaveProperty('favorite');
            expect(closedAfter(lunch)).not.toHaveProperty('favorite');
        });

        it('ignores a view the web gave no favorite, and one that is not showing', () => {
            expect(closedAfter({ name: 'Lunch' }, true)).not.toHaveProperty('favorite');

            const service = createService();
            service.open({ url: 'https://lunch.example/', miniApp: { name: 'Lunch', favorite: false } });
            const events = record(service);
            service.setFavorite('view-9', true);
            service.close('view-1', 'user');
            expect(events[0]).not.toHaveProperty('favorite');
        });
    });
});
