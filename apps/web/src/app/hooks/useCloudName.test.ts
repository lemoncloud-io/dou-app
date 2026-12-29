import { renderHook } from '@testing-library/react';

import { knownCloudName, useCloudName, useKnownCloudName } from './useCloudName';

jest.mock('./useCloudCatalog', () => ({
    useCloudSessionCatalog: () => ({ clouds: [{ id: '1000002', name: 'Lemon' }] }),
}));
jest.mock('./useCachedCloudNames', () => ({ useCachedCloudNames: () => ({ '1000009': 'Lime' }) }));

describe('knownCloudName', () => {
    const catalog = [
        { id: '1000002', name: 'Lemon' },
        { id: '1000004', name: '' },
    ];

    it('prefers the cached name over the catalog name', () => {
        expect(knownCloudName('1000002', { '1000002': 'Lemon (renamed)' }, catalog)).toBe('Lemon (renamed)');
    });

    it('names an invited cloud, which only the cache knows', () => {
        expect(knownCloudName('1000009', { '1000009': 'Lime' }, catalog)).toBe('Lime');
    });

    it('falls back to the catalog name, then to nothing, never the id', () => {
        expect(knownCloudName('1000002', {}, catalog)).toBe('Lemon');
        expect(knownCloudName('1000004', {}, catalog)).toBe('');
        expect(knownCloudName('1000010', {}, catalog)).toBe('');
    });

    it('is empty without an id', () => {
        expect(knownCloudName(undefined, { '1000002': 'Lemon' }, catalog)).toBe('');
    });
});

describe('useCloudName', () => {
    it('reads the catalog and the cache together', () => {
        const { result } = renderHook(() => useCloudName());

        expect(result.current('1000002')).toBe('Lemon');
        expect(result.current('1000009')).toBe('Lime');
        expect(result.current('1000010')).toBe('1000010');
    });
});

describe('useKnownCloudName', () => {
    it('is empty, not the id, for a cloud nothing names', () => {
        const { result } = renderHook(() => useKnownCloudName());

        expect(result.current('1000002')).toBe('Lemon');
        expect(result.current('1000010')).toBe('');
    });
});
