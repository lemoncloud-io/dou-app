import type {
    CloudDelegationTokenView,
    CloudInviteAcceptBody,
    CloudInviteAcceptTokenView,
    CloudMemberView,
    CloudView,
    LinkSentView,
    LoginUserBody,
    MyInviteView,
    RegisterUserV2Body,
    UserBody,
    UserTokenView,
} from '@lemoncloud/chatic-backend-api';
import type { VerifyNativeTokenBody } from '@lemoncloud/chatic-backend-api/dist/modules/auth/oauth2/oauth2-types';
import type {
    FindAliasBody,
    FindAliasView,
    InviteAcceptCodeInput,
    LoginInviteInput,
    VerifyAliasBody,
    VerifyAliasView,
    VerifyOAuthCodeBody,
} from '@chatic/http';
import type { DomainUser } from '@chatic/data-model';
import type { DataContext } from '@chatic/data-model';
import type { AuthHttpDomainGateway } from '../gateways';
import { toDomainUserFromHttp } from './httpUserMapping';
import type { AdminEndpointOptions } from './SubscriptionHttpDataSource';

export interface IAuthHttpDataSource {
    registerUser(body: UserBody, context: DataContext): Promise<DomainUser>;
    registerUserV2(
        body: RegisterUserV2Body,
        email: boolean | undefined,
        context: DataContext,
        opts?: AdminEndpointOptions
    ): Promise<DomainUser>;
    findAlias(body: FindAliasBody): Promise<FindAliasView>;
    verifyAlias(body: VerifyAliasBody): Promise<VerifyAliasView>;
    loginWithInviteCode(input: LoginInviteInput): Promise<UserTokenView>;
    fetchInviteInfo(input: { code: string; backend: string }): Promise<MyInviteView>;

    registerDevice(deviceId: string): Promise<UserTokenView>;
    login(body: LoginUserBody, email?: boolean): Promise<UserTokenView>;
    verifyNativeToken(body: VerifyNativeTokenBody): Promise<UserTokenView>;
    exchangeCode(input: { provider: string; code: string }): Promise<UserTokenView>;
    verifyOAuthCode(body: VerifyOAuthCodeBody): Promise<UserTokenView>;
    delegateCloud(target: string): Promise<CloudDelegationTokenView>;
    sendInviteAcceptCode(input: InviteAcceptCodeInput): Promise<LinkSentView>;
    issueInviteAcceptToken(body: Omit<CloudInviteAcceptBody, 'purpose'>): Promise<CloudInviteAcceptTokenView>;
    linkGuest(target: string): Promise<CloudMemberView>;
    listJoinedClouds(): Promise<CloudView[]>;
    exchangeToken(input: {
        baseURL: string;
        body: Parameters<AuthHttpDomainGateway['exchangeToken']>[0]['body'];
    }): Promise<UserTokenView>;
}

export class AuthHttpDataSource implements IAuthHttpDataSource {
    constructor(private readonly gateway: AuthHttpDomainGateway) {}

    async registerUser(body: UserBody, context: DataContext): Promise<DomainUser> {
        const view = await this.gateway.registerUser(body);
        return toDomainUserFromHttp(view, context);
    }

    async registerUserV2(
        body: RegisterUserV2Body,
        email: boolean | undefined,
        context: DataContext,
        opts?: AdminEndpointOptions
    ): Promise<DomainUser> {
        const view = await this.gateway.registerUserV2(body, email, opts);
        return toDomainUserFromHttp(view, context);
    }

    findAlias(body: FindAliasBody): Promise<FindAliasView> {
        return this.gateway.findAlias(body);
    }

    verifyAlias(body: VerifyAliasBody): Promise<VerifyAliasView> {
        return this.gateway.verifyAlias(body);
    }

    loginWithInviteCode(input: LoginInviteInput): Promise<UserTokenView> {
        return this.gateway.loginInvite(input);
    }

    async fetchInviteInfo(input: { code: string; backend: string }): Promise<MyInviteView> {
        return withLast4(await this.gateway.inviteInfo(input));
    }

    registerDevice(deviceId: string): Promise<UserTokenView> {
        return this.gateway.registerDevice(deviceId);
    }

    login(body: LoginUserBody, email?: boolean): Promise<UserTokenView> {
        return this.gateway.login(body, email);
    }

    verifyNativeToken(body: VerifyNativeTokenBody): Promise<UserTokenView> {
        return this.gateway.verifyNativeToken(body);
    }

    exchangeCode(input: { provider: string; code: string }): Promise<UserTokenView> {
        return this.gateway.exchangeCode(input);
    }

    verifyOAuthCode(body: VerifyOAuthCodeBody): Promise<UserTokenView> {
        return this.gateway.verifyOAuthCode(body);
    }

    delegateCloud(target: string): Promise<CloudDelegationTokenView> {
        return this.gateway.delegateCloud(target);
    }

    sendInviteAcceptCode(input: InviteAcceptCodeInput): Promise<LinkSentView> {
        return this.gateway.sendInviteAcceptCode(input);
    }

    issueInviteAcceptToken(body: Omit<CloudInviteAcceptBody, 'purpose'>): Promise<CloudInviteAcceptTokenView> {
        return this.gateway.issueInviteAcceptToken(body);
    }

    linkGuest(target: string): Promise<CloudMemberView> {
        return this.gateway.linkGuest(target);
    }

    async listJoinedClouds(): Promise<CloudView[]> {
        const result = await this.gateway.listJoinedClouds();
        return result?.list ?? [];
    }

    exchangeToken(input: {
        baseURL: string;
        body: Parameters<AuthHttpDomainGateway['exchangeToken']>[0]['body'];
    }): Promise<UserTokenView> {
        return this.gateway.exchangeToken(input);
    }
}

const withLast4 = (view: MyInviteView): MyInviteView => {
    if (view.last4 || !view.phone) return view;
    const digits = view.phone.replace(/\D/g, '');
    return digits.length >= 4 ? { ...view, last4: digits.slice(-4) } : view;
};
