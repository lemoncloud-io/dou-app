import { renderHook } from '@testing-library/react';

import { runtime } from '@chatic/runtime-react';

import { divergenceReporter } from '../../../runtime/logging/divergenceReporter';
import { holdCloudName } from '../../../utils/cloudNameHold';
import { useCloudNameRepair } from './useCloudNameRepair';

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({ data: { useRuntimeRepositories: jest.fn() } })
);
jest.mock('../../../runtime/logging/divergenceReporter', () => ({ divergenceReporter: { cloudName: jest.fn() } }));

type Row = { id: string; cid?: string; name?: string; cloudType?: string };
let rows: Record<string, Row> = {};
const cacheRead = jest.fn(async (id: string) => rows[id] ?? null);
const cacheWrite = jest.fn(async (row: Row) => {
    rows[row.id] = { ...rows[row.id], ...row };
});
const repositories = { cloud: { cacheRead, cacheWrite } };
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

const repair = async (id: string, listed: string, cached: string, listReadAt = Date.now()) => {
    const clouds = [{ id, name: listed }] as Parameters<typeof useCloudNameRepair>[0];
    const names = { [id]: cached };
    renderHook(() => useCloudNameRepair(clouds, names, listReadAt));
    await settle();
};

beforeEach(() => {
    jest.clearAllMocks();
    rows = {};
    (runtime.data.useRuntimeRepositories as jest.Mock).mockReturnValue(repositories);
});

describe('useCloudNameRepair', () => {
    it('writes only the listed name over a stale cached one', async () => {
        rows.a = { id: 'a', cid: 'a', name: 'Lemon', cloudType: 'owner' };
        await repair('a', 'Lime', 'Lemon');

        expect(cacheWrite).toHaveBeenCalledWith({ id: 'a', cid: 'a', name: 'Lime', cloudType: 'owner' });
        expect(divergenceReporter.cloudName).toHaveBeenCalledWith({
            cid: 'a',
            cachedName: 'Lime',
            catalogName: 'Lime',
        });
    });

    it('leaves a name that already agrees alone', async () => {
        rows.a = { id: 'a', cid: 'a', name: 'Lime' };
        await repair('a', 'Lime', 'Lime');

        expect(cacheRead).not.toHaveBeenCalled();
        expect(cacheWrite).not.toHaveBeenCalled();
    });

    it('does not write an old listed name over a rename that is being saved or was just saved', async () => {
        rows.b = { id: 'b', cid: 'b', name: 'Renamed' };
        const release = holdCloudName('b');
        await repair('b', 'Old', 'Renamed');
        release('Renamed');
        await repair('b', 'Old', 'Renamed');

        expect(cacheWrite).not.toHaveBeenCalled();
        expect(divergenceReporter.cloudName).not.toHaveBeenCalled();
    });

    it('stops when a rename starts between the read and the write', async () => {
        rows.c = { id: 'c', cid: 'c', name: 'Lemon' };
        cacheRead.mockImplementationOnce(async id => {
            holdCloudName('c');
            return rows[id];
        });
        await repair('c', 'Old', 'Lemon');

        expect(cacheWrite).not.toHaveBeenCalled();
    });

    it('reports the names that still differ when the cache cannot be written', async () => {
        rows.a = { id: 'a', cid: 'a', name: 'Lemon' };
        cacheWrite.mockRejectedValueOnce(new Error('quota'));
        await repair('a', 'Lime', 'Lemon');

        expect(divergenceReporter.cloudName).toHaveBeenCalledWith({
            cid: 'a',
            cachedName: 'Lemon',
            catalogName: 'Lime',
        });
    });
});
