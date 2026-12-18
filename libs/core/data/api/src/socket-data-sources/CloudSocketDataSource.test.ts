import { CloudSocketDataSource } from './CloudSocketDataSource';
import { createMockSocketGateways, type MockSocketGatewayBundle } from '../gateways/__mocks__/MockSocketGateways';
import type { DataContext } from '@chatic/data-model';
import type { CloudUpdateInput } from '@lemoncloud/chatic-sockets-api';

describe('CloudSocketDataSource', () => {
    let mockGateways: MockSocketGatewayBundle;
    let dataSource: CloudSocketDataSource;
    const context: DataContext = { cid: 'cloud-a', sid: 'site-1', uid: 'me' };

    beforeEach(() => {
        mockGateways = createMockSocketGateways();
        dataSource = new CloudSocketDataSource(mockGateways.cloud, mockGateways.cloudMembership);
    });

    it('getCloud sends the request as the cloud.get action and maps it to a domain model', async () => {
        const payload = { cloudId: 'cloud-a' } as any;
        mockGateways.cloud.get.mockResolvedValue({ id: 'cloud-a', name: 'My Cloud' });

        const result = await dataSource.getCloud(payload, context);

        expect(mockGateways.cloud.get).toHaveBeenCalledWith(payload);
        expect(result).toMatchObject({ id: 'cloud-a', name: 'My Cloud', cid: 'cloud-a' });
    });

    it('updateCloud sends the request as the cloud.update action and maps it to a domain model', async () => {
        const payload: CloudUpdateInput = { cloudId: 'cloud-a', name: 'My Cloud' };
        mockGateways.cloud.update.mockResolvedValue({ id: 'cloud-a', name: 'My Cloud' });

        const result = await dataSource.updateCloud(payload, context);

        expect(mockGateways.cloud.update).toHaveBeenCalledWith(payload);
        expect(result).toMatchObject({ id: 'cloud-a', cid: 'cloud-a' });
    });

    it('leaveCloud without a user sends an empty cloud.leave, so the server reads it as leaving', async () => {
        mockGateways.cloudMembership.leave.mockResolvedValue({ userId: 'me', status: 'leaved' });

        await dataSource.leaveCloud();

        expect(mockGateways.cloudMembership.leave).toHaveBeenCalledWith({});
        expect(mockGateways.cloud.get).not.toHaveBeenCalled();
    });

    it('leaveCloud with a user sends that user, which the server reads as removing them', async () => {
        mockGateways.cloudMembership.leave.mockResolvedValue({ userId: 'u-2', status: 'banned' });

        const result = await dataSource.leaveCloud('u-2');

        expect(mockGateways.cloudMembership.leave).toHaveBeenCalledWith({ userId: 'u-2' });
        expect(result).toMatchObject({ userId: 'u-2', status: 'banned' });
    });

    it('rejoinCloud lifts the restriction of one user', async () => {
        mockGateways.cloudMembership.rejoin.mockResolvedValue({ userId: 'u-2', status: 'banned', rejoinedVia: 'lift' });

        await dataSource.rejoinCloud('u-2');

        expect(mockGateways.cloudMembership.rejoin).toHaveBeenCalledWith({ userId: 'u-2' });
    });

    it('listCloudLeaves unwraps the list and reads a missing one as empty', async () => {
        mockGateways.cloudMembership.listLeave.mockResolvedValueOnce({ list: [{ userId: 'u-2' }], total: 1 });
        mockGateways.cloudMembership.listLeave.mockResolvedValueOnce(null);

        await expect(dataSource.listCloudLeaves()).resolves.toEqual([{ userId: 'u-2' }]);
        await expect(dataSource.listCloudLeaves()).resolves.toEqual([]);
    });
});
