import type { CloudUpdateInput } from '@lemoncloud/chatic-sockets-api';
import type { CloudLeaveView, CloudView } from '@lemoncloud/chatic-backend-api';
import type { DomainCloud } from '@chatic/data-model';
import { toDomainCloud } from '@chatic/data-model';
import type { DataContext } from '@chatic/data-model';
import type { CloudMembershipSocketDomainGateway, CloudSocketDomainGateway } from '../gateways';

export type CloudGetInput = Parameters<CloudSocketDomainGateway['get']>[0];

export interface ICloudSocketDataSource {
    getCloud(payload: CloudGetInput, context: DataContext): Promise<DomainCloud>;
    updateCloud(payload: CloudUpdateInput, context: DataContext): Promise<DomainCloud>;
    leaveCloud(userId?: string): Promise<CloudLeaveView>;
    rejoinCloud(userId: string): Promise<CloudLeaveView>;
    listCloudLeaves(): Promise<CloudLeaveView[]>;
}

export class CloudSocketDataSource implements ICloudSocketDataSource {
    constructor(
        private readonly gateway: CloudSocketDomainGateway,
        private readonly membership: CloudMembershipSocketDomainGateway
    ) {}

    public async getCloud(payload: CloudGetInput, context: DataContext): Promise<DomainCloud> {
        const remote = await this.gateway.get<CloudView>(payload);
        return toDomainCloud((remote || {}) as CloudView, context);
    }

    public async updateCloud(payload: CloudUpdateInput, context: DataContext): Promise<DomainCloud> {
        const remote = await this.gateway.update<CloudView>(payload);
        return toDomainCloud((remote || {}) as CloudView, context);
    }

    public async leaveCloud(userId?: string): Promise<CloudLeaveView> {
        return this.membership.leave<CloudLeaveView>(userId ? { userId } : {});
    }

    public async rejoinCloud(userId: string): Promise<CloudLeaveView> {
        return this.membership.rejoin<CloudLeaveView>({ userId });
    }

    public async listCloudLeaves(): Promise<CloudLeaveView[]> {
        const result = await this.membership.listLeave<{ list?: CloudLeaveView[] } | null>({});
        return result?.list ?? [];
    }
}
