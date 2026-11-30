import { WebStorageAdapter } from './webStorageAdapter';

describe('WebStorageAdapter', () => {
    it('keeps a WebStorageAdapter over a DOM Storage, in one JSON value per partition', async () => {
        sessionStorage.clear();
        const scope = { getContext: () => ({ cid: 'c1', uid: 'u1' }), setContext: () => undefined };
        const table = new WebStorageAdapter(sessionStorage, 'invitecloud', scope);

        await table.save('a', { id: 'a', cid: 'a', name: 'A' } as never);

        expect(sessionStorage.length).toBe(1);
        const key = sessionStorage.key(0) ?? '';
        expect(key.startsWith('chatic-cache:invitecloud:')).toBe(true);
        expect(Object.keys(JSON.parse(sessionStorage.getItem(key) ?? '{}'))).toEqual(['a']);
    });
});
