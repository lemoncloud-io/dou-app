import { loadMyCloudGrants } from './useCloudGrants';

jest.mock('@chatic/runtime-react', () => require('@chatic/runtime-react/testing').fakeRuntimeModule({}));

const grant = (id: string) => ({ id, status: 'active' });

describe('loadMyCloudGrants', () => {
    it("reads each joined cloud's own keys and drops clouds with none", async () => {
        const listGrants = jest.fn(async (cloudId: string) => ({ list: cloudId === 'c1' ? [grant('g1')] : [] }));
        const api = {
            listJoinedClouds: async () => [
                { id: 'c1', name: 'One', isOwner: true },
                { id: 'c2', name: 'Two', isOwner: false },
            ],
            listGrants,
        };

        await expect(loadMyCloudGrants(api as never)).resolves.toEqual({
            groups: [{ cloud: { id: 'c1', name: 'One', isOwner: true }, grants: [grant('g1')] }],
            partial: false,
        });
        expect(listGrants).toHaveBeenCalledWith('c1', { mine: true });
        expect(listGrants).toHaveBeenCalledWith('c2', { mine: true });
    });

    it('keeps what it read and marks the list partial when one cloud fails', async () => {
        const api = {
            listJoinedClouds: async () => [
                { id: 'c1', name: 'One', isOwner: true },
                { id: 'c2', name: 'Two', isOwner: false },
            ],
            listGrants: async (cloudId: string) => {
                if (cloudId === 'c2') throw new Error('403 FORBIDDEN');
                return { list: [grant('g1')] };
            },
        };

        const result = await loadMyCloudGrants(api as never);

        expect(result.partial).toBe(true);
        expect(result.groups.map(group => group.cloud.id)).toEqual(['c1']);
    });

    it('fails when the cloud list fails', async () => {
        const api = { listJoinedClouds: async () => Promise.reject(new Error('offline')), listGrants: jest.fn() };

        await expect(loadMyCloudGrants(api as never)).rejects.toThrow('offline');
    });
});
