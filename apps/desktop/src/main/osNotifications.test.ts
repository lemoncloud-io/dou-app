const created: MockNotification[] = [];

class MockNotification {
    static isSupported = (): boolean => true;
    readonly handlers = new Map<string, () => void>();
    show = jest.fn();
    constructor(readonly options: { title: string; body: string }) {
        created.push(this);
    }
    on(event: string, handler: () => void): this {
        this.handlers.set(event, handler);
        return this;
    }
    emit(event: string): void {
        this.handlers.get(event)?.();
    }
}

jest.mock('electron', () => ({
    app: { getPath: () => '/data/userData', dock: { bounce: jest.fn() } },
    nativeImage: {},
    Notification: MockNotification,
}));
jest.mock('./bringToFront', () => ({ bringToFront: jest.fn() }));

import { bringToFront } from './bringToFront';
import { MAX_RETAINED_NOTIFICATIONS, retainedNotificationCount, showOsNotification } from './osNotifications';

const win = { isFocused: () => true, flashFrame: jest.fn() } as unknown as Parameters<typeof showOsNotification>[0];

const show = (deeplink?: string, open: (link: string) => void = jest.fn()): MockNotification => {
    showOsNotification(win, { title: 't', body: 'b', deeplink }, open);
    return created[created.length - 1];
};

const releaseAll = (): void => {
    for (const notification of created.splice(0)) notification.emit('failed');
};

describe('showOsNotification', () => {
    afterEach(releaseAll);

    it('keeps the notification alive until it is clicked, so the click still opens its link', () => {
        const open = jest.fn();
        const notification = show('chatic-open:|place-2|channel-9|root-1', open);
        expect(retainedNotificationCount()).toBe(1);

        notification.emit('click');

        expect(bringToFront).toHaveBeenCalledWith(win);
        expect(open).toHaveBeenCalledWith('chatic-open:|place-2|channel-9|root-1');
        expect(retainedNotificationCount()).toBe(0);
    });

    it('lets go of a notification that failed', () => {
        show().emit('failed');
        expect(retainedNotificationCount()).toBe(0);
    });

    it('keeps a closed one, since a banner that timed out can still be clicked from the notification center', () => {
        const open = jest.fn();
        const notification = show('chatic-open:|place-2|channel-9|root-1', open);
        notification.emit('close');

        expect(retainedNotificationCount()).toBe(1);
        notification.emit('click');
        expect(open).toHaveBeenCalledWith('chatic-open:|place-2|channel-9|root-1');
    });

    it('keeps only the newest ones when macOS never reports a close', () => {
        const open = jest.fn();
        for (let i = 0; i < MAX_RETAINED_NOTIFICATIONS + 5; i++) show(`link-${i}`, open);

        expect(retainedNotificationCount()).toBe(MAX_RETAINED_NOTIFICATIONS);
        created[0].emit('failed');
        expect(retainedNotificationCount()).toBe(MAX_RETAINED_NOTIFICATIONS);
        created[created.length - 1].emit('click');
        expect(retainedNotificationCount()).toBe(MAX_RETAINED_NOTIFICATIONS - 1);
        expect(open).toHaveBeenCalledWith(`link-${MAX_RETAINED_NOTIFICATIONS + 4}`);
    });
});
