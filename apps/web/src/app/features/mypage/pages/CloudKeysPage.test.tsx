import '@testing-library/jest-dom';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { CloudGrantListView, CloudGrantView, CloudMember } from '../lib/cloudGrants';
import { CloudKeysPage } from './CloudKeysPage';

const navigate = jest.fn();
const toast = jest.fn();
const issue = jest.fn();
const revoke = jest.fn();
const update = jest.fn();
let owned: { cloud?: { id: string; name: string }; isResolved: boolean };
let grants: { data?: CloudGrantListView; isLoading: boolean; isError: boolean; refetch: jest.Mock };
let members: { data?: CloudMember[]; isLoading: boolean; isError: boolean; refetch: jest.Mock };

jest.mock('react-router-dom', () => ({
    useParams: () => ({ cloudId: 'CL1' }),
    Navigate: ({ to }: { to: string }) => <p>redirect:{to}</p>,
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));
jest.mock('../../../ui/components', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
jest.mock('../hooks/useOwnedCloud', () => ({ useOwnedCloud: () => owned }));
jest.mock('../hooks/useCloudGrants', () => ({
    useCloudGrants: () => grants,
    useCloudMembers: () => members,
    useCloudGrantsApi: () => ({ myUserId: 'U1' }),
    useIssueCloudGrant: () => ({ mutateAsync: issue, isPending: false }),
    useUpdateCloudGrant: () => ({ mutateAsync: update, isPending: false }),
    useRevokeCloudGrant: () => ({ mutateAsync: revoke, isPending: false }),
}));

const K = 'mypage.cloudManage.keys';

const key = (patch: Partial<CloudGrantView>): CloudGrantView =>
    ({
        id: 'g1',
        kind: 'session',
        profile: 'self-deploy',
        userId: 'U1',
        cloudId: 'CL1',
        workspaceId: 'W1',
        issuedBy: 'U1',
        issuedByRole: 'owner',
        issuedAt: Date.now(),
        expiresAt: Date.now() + 7 * 24 * 3600 * 1000,
        status: 'active',
        region: 'ap-northeast-2',
        ...patch,
    }) as CloudGrantView;

const policy = { enabled: true, maxActive: 5, active: 2, days: [7, 90, null] } as CloudGrantListView['policy$'];

beforeEach(() => {
    jest.clearAllMocks();
    owned = { cloud: { id: 'CL1', name: 'Lemon' }, isResolved: true };
    members = {
        data: [
            { userId: 'U1', name: 'Owner', role: 'owner' },
            { userId: 'U2', name: 'Member', role: 'member' },
        ],
        isLoading: false,
        isError: false,
        refetch: jest.fn(),
    };
    grants = {
        data: {
            cloudId: 'CL1',
            policy$: policy,
            total: 3,
            list: [
                key({
                    id: 'g1',
                    userId: 'U1',
                    canCreateApps: true,
                    apps: [{ app: '*', perms: ['read', 'edit', 'delete'] }],
                }),
                key({ id: 'g2', userId: 'U2', apps: [{ app: 'shop', perms: ['read'] }] }),
                key({ id: 'g3', userId: 'U2', status: 'revoked', revokedAt: Date.now() }),
            ],
        },
        isLoading: false,
        isError: false,
        refetch: jest.fn(),
    };
});

describe('CloudKeysPage', () => {
    it("shows each member's active keys with their access and the ended keys apart", () => {
        render(<CloudKeysPage />);

        expect(screen.getByText(`${K}.access.ownerAllShort`)).toBeInTheDocument();
        expect(screen.getByText(`shop · ${K}.perm.read`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.endedTitle`)).toBeInTheDocument();
        expect(screen.getAllByText(`${K}.edit.title`)).toHaveLength(1);
    });

    it('issues an owner key for every app and app creation', async () => {
        issue.mockResolvedValue(key({ id: 'g9' }));
        render(<CloudKeysPage />);

        fireEvent.click(screen.getAllByText(`${K}.issueTo`)[0]);
        fireEvent.click(await screen.findByText(`${K}.issue.next`));
        fireEvent.click(await screen.findByText(`${K}.issue.submit`));

        await waitFor(() =>
            expect(issue).toHaveBeenCalledWith(
                expect.objectContaining({
                    userId: 'U1',
                    canCreateApps: true,
                    apps: [{ app: '*', perms: ['read', 'edit', 'delete'] }],
                })
            )
        );
    });

    it('keeps "next" off for a member key with no app and no app creation', async () => {
        render(<CloudKeysPage />);

        fireEvent.click(screen.getAllByText(`${K}.issueTo`)[1]);

        expect(await screen.findByText(`${K}.issue.next`)).toBeDisabled();
    });

    it('keeps the saved app access when "all apps" is turned on and off again', async () => {
        update.mockResolvedValue(key({ id: 'g2' }));
        render(<CloudKeysPage />);

        fireEvent.click(screen.getByText(`${K}.edit.title`));
        const allApps = await screen.findByRole('switch', { name: `${K}.access.allApps` });
        expect(screen.getAllByText(`shop · ${K}.perm.read`)).toHaveLength(2);
        fireEvent.click(allApps);
        fireEvent.click(allApps);
        fireEvent.click(screen.getByText(`${K}.edit.save`));

        await waitFor(() =>
            expect(update).toHaveBeenCalledWith({
                grantId: 'g2',
                canCreateApps: false,
                apps: [{ app: 'shop', perms: ['read'] }],
            })
        );
    });

    it('keeps "save" off when the edit leaves the key with nothing', async () => {
        grants.data = {
            ...(grants.data as CloudGrantListView),
            list: [key({ id: 'g2', userId: 'U2', canCreateApps: true, apps: [] })],
        };
        render(<CloudKeysPage />);

        fireEvent.click(screen.getByText(`${K}.edit.title`));
        fireEvent.click(await screen.findByRole('switch', { name: `${K}.access.createApps` }));

        expect(screen.getByText(`${K}.edit.save`)).toBeDisabled();
    });

    it('offers only the lifetimes the policy allows', async () => {
        grants.data = { ...(grants.data as CloudGrantListView), policy$: { ...policy, days: [7, 90] } };
        render(<CloudKeysPage />);

        fireEvent.click(screen.getAllByText(`${K}.issueTo`)[0]);

        expect(await screen.findByText(`${K}.issue.days90`)).toBeInTheDocument();
        expect(screen.queryByText(`${K}.value.noExpiry`)).not.toBeInTheDocument();
    });

    it('shows the save-failed message, not the load-failed one, when a write fails', async () => {
        revoke.mockRejectedValue(new Error('boom'));
        render(<CloudKeysPage />);

        fireEvent.click(screen.getAllByText(`${K}.revoke`)[1]);
        fireEvent.click((await screen.findAllByText(`${K}.revoke`)).at(-1) as HTMLElement);

        await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: `${K}.saveFailed`, variant: 'destructive' }));
    });

    it('revokes one key after the confirm', async () => {
        revoke.mockResolvedValue({ revoked: ['g2'] });
        render(<CloudKeysPage />);

        fireEvent.click(screen.getAllByText(`${K}.revoke`)[1]);
        fireEvent.click((await screen.findAllByText(`${K}.revoke`)).at(-1) as HTMLElement);

        await waitFor(() => expect(revoke).toHaveBeenCalledWith({ grantId: 'g2' }));
        expect(toast).toHaveBeenCalledWith({ title: `${K}.revoked` });
    });

    it('says keys are off and offers no issue button when the policy is disabled', () => {
        grants.data = { ...(grants.data as CloudGrantListView), policy$: { ...policy, enabled: false } };

        render(<CloudKeysPage />);

        expect(screen.getByText(`${K}.disabled`)).toBeInTheDocument();
        expect(screen.queryByText(`${K}.issueTo`)).not.toBeInTheDocument();
    });

    it('leaves for the cloud list when the cloud is not mine', () => {
        owned = { cloud: undefined, isResolved: true };

        render(<CloudKeysPage />);

        expect(screen.getByText('redirect:/mypage/cloud-manage')).toBeInTheDocument();
    });
});
