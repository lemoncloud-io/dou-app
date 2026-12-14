import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { IndexedDbRow } from '@chatic/data-local';
import { logger } from '@chatic/logger';
import { IndexedDBDatabase } from './IndexedDBDatabase';

jest.mock('@chatic/logger', () => ({
    logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

if (typeof globalThis.structuredClone !== 'function') {
    globalThis.structuredClone = (<T>(value: T): T => JSON.parse(JSON.stringify(value)) as T) as typeof structuredClone;
}

const rowOf = (id: string) =>
    ({ key: `user:c1:u1:${id}`, type: 'user', cid: 'c1', uid: 'u1', id, data: { id } }) as unknown as IndexedDbRow<'user'>;

const failingOpen = (): IDBOpenDBRequest => {
    const request: Partial<IDBOpenDBRequest> & { error: DOMException } = {
        error: new DOMException('Connection to Indexed Database server lost', 'UnknownError'),
    };
    setTimeout(() => request.onerror?.call(request as IDBOpenDBRequest, new Event('error')));
    return request as IDBOpenDBRequest;
};

describe('IndexedDBDatabase opening', () => {
    let open: jest.SpyInstance;

    beforeEach(() => {
        jest.clearAllMocks();
        globalThis.indexedDB = new IDBFactory();
        open = jest.spyOn(indexedDB, 'open');
    });

    afterEach(() => {
        open.mockRestore();
    });

    it('opens again on the next use after a failed open, instead of failing for the rest of the page', async () => {
        open.mockImplementationOnce(failingOpen);
        const db = new IndexedDBDatabase();

        await db.save(rowOf('a'));

        expect(await db.load('user:c1:u1:a')).toMatchObject({ id: 'a' });
        expect(open).toHaveBeenCalledTimes(2);
        expect(logger.error).toHaveBeenCalledWith(
            'CACHE',
            'web cache failed to open',
            expect.objectContaining({ data: { attempt: 1 } })
        );
    });

    it('shares one reopen between calls that arrive together', async () => {
        open.mockImplementationOnce(failingOpen);
        const db = new IndexedDBDatabase();

        await Promise.all([db.save(rowOf('a')), db.save(rowOf('b')), db.load('x')]);

        expect(open).toHaveBeenCalledTimes(2);
    });

    it('spends one attempt on a burst of calls whose shared reopen fails, and leaves the next call one more', async () => {
        open.mockImplementationOnce(failingOpen).mockImplementationOnce(failingOpen);
        const db = new IndexedDBDatabase();

        const burst = await Promise.allSettled([db.load('x'), db.load('y'), db.load('z')]);

        expect(burst.map(result => result.status)).toEqual(['rejected', 'rejected', 'rejected']);
        expect(open).toHaveBeenCalledTimes(2);
        await db.save(rowOf('a'));
        expect(open).toHaveBeenCalledTimes(3);
    });

    it('counts an open that throws at once, such as storage being disabled, and logs it', async () => {
        open.mockImplementation(() => {
            throw new DOMException('The operation is insecure.', 'SecurityError');
        });
        const db = new IndexedDBDatabase();

        for (let call = 0; call < 5; call += 1) {
            await expect(db.load('x')).rejects.toMatchObject({ name: 'SecurityError' });
        }

        expect(open).toHaveBeenCalledTimes(3);
        expect(logger.error).toHaveBeenLastCalledWith(
            'CACHE',
            'web cache failed to open',
            expect.objectContaining({ data: { attempt: 3 } })
        );
    });

    it('gives a later failure fresh attempts once an open has succeeded', async () => {
        open.mockImplementationOnce(failingOpen).mockImplementationOnce(failingOpen);
        const db = new IndexedDBDatabase();
        await expect(db.load('x')).rejects.toMatchObject({ name: 'UnknownError' });
        await db.save(rowOf('a'));
        expect(open).toHaveBeenCalledTimes(3);

        const connection = await (db as unknown as { dbPromise: Promise<IDBDatabase> }).dbPromise;
        open.mockImplementation(failingOpen);
        connection.onclose?.call(connection, new Event('close'));

        await expect(db.load('x')).rejects.toMatchObject({ name: 'UnknownError' });
        await expect(db.load('x')).rejects.toMatchObject({ name: 'UnknownError' });
        await expect(db.load('x')).rejects.toMatchObject({ name: 'UnknownError' });
        expect(open).toHaveBeenCalledTimes(6);
    });

    it('stops reopening after three failed opens in a row', async () => {
        open.mockImplementation(failingOpen);
        const db = new IndexedDBDatabase();

        await expect(db.load('x')).rejects.toMatchObject({ name: 'UnknownError' });
        await expect(db.load('x')).rejects.toMatchObject({ name: 'UnknownError' });
        await expect(db.load('x')).rejects.toMatchObject({ name: 'UnknownError' });

        expect(open).toHaveBeenCalledTimes(3);
    });
});
