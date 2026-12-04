import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useParams } from 'react-router-dom';

import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { Button } from '@chatic/design-system-primitives/components/ui/button';
import { MenuCard } from '@chatic/design-system-patterns-mobile';
import { IconSpinner } from '@chatic/design-system-assets/icons';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { cloudDisplayName } from '../../../utils';
import { ConfirmDialog } from '../../channels/components/ConfirmDialog';
import { CloudIdentity } from '../components/CloudIdentity';
import { accessLines } from '../components/AppPermsEditor';
import { EditGrantSheet } from '../components/EditGrantSheet';
import { GrantKeyItem } from '../components/GrantKeyItem';
import { IssueGrantSheet } from '../components/IssueGrantSheet';
import { SectionLabel } from '../components/SectionLabel';
import {
    useCloudApps,
    useCloudGrants,
    useCloudGrantsApi,
    useCloudMembers,
    useIssueCloudGrant,
    useRevokeCloudGrant,
    useUpdateCloudGrant,
} from '../hooks/useCloudGrants';
import { useOwnedCloud } from '../hooks/useOwnedCloud';
import { type CloudGrantBody, type CloudGrantView, type CloudMember, type GrantAccess } from '../lib/cloudGrants';
import { classifyGrantError } from '../lib/grantError';

type RevokeTarget = { grantId: string } | { all: 1 } | undefined;

const ERROR_TOAST_KEY: Partial<Record<ReturnType<typeof classifyGrantError>, string>> = {
    limit: 'mypage.cloudManage.keys.limitReached',
    disabled: 'mypage.cloudManage.keys.disabled',
    revokeUnconfirmed: 'mypage.cloudManage.keys.revokeUnconfirmed',
    rateLimited: 'mypage.cloudManage.keys.rateLimited',
    invalid: 'mypage.cloudManage.keys.invalid',
};

export const CloudKeysPage = () => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { toast } = useToast();
    const { cloudId = '' } = useParams<{ cloudId: string }>();
    const { cloud, isResolved } = useOwnedCloud(cloudId);
    const grants = useCloudGrants(cloudId);
    const members = useCloudMembers(cloudId);
    const cloudApps = useCloudApps(cloudId);
    const update = useUpdateCloudGrant(cloudId);
    const [editing, setEditing] = useState<CloudGrantView>();
    const issue = useIssueCloudGrant(cloudId);
    const revoke = useRevokeCloudGrant(cloudId);
    const [issueFor, setIssueFor] = useState<string>();
    const [revokeTarget, setRevokeTarget] = useState<RevokeTarget>();
    const { myUserId } = useCloudGrantsApi();

    if (isResolved && !cloud) {
        return <Navigate to={ROUTES.mypage.cloud.manage} replace />;
    }

    const cloudName = cloud ? cloudDisplayName(cloud) : '';

    const policy = grants.data?.policy$;
    const list = grants.data?.list ?? [];
    const memberList = members.data ?? [];
    const appList = cloudApps.data ?? [];
    const hasAppList = !!cloudApps.data;
    const isOwnerId = (userId: string): boolean =>
        memberList.some(member => member.userId === userId && member.role === 'owner');
    const accessOf = (item: CloudGrantView) =>
        accessLines(t, appList, item.userId, isOwnerId(item.userId), item, memberName(item.userId));
    const activeKeys = list.filter(item => item.status === 'active');
    const endedKeys = list.filter(item => item.status !== 'active');
    const canIssue = !!policy && policy.enabled && policy.active < policy.maxActive;
    const isLimitReached = !!policy && policy.active >= policy.maxActive;

    const memberName = (userId: string): string => {
        const found = memberList.find(member => member.userId === userId);
        if (!found) return t('mypage.cloudManage.keys.formerMember');
        return found.userId === myUserId ? t('mypage.cloudManage.keys.memberMe', { name: found.name }) : found.name;
    };

    const toastError = (error: unknown) => {
        const kind = classifyGrantError(error);
        toast({ title: t(ERROR_TOAST_KEY[kind] ?? 'mypage.cloudManage.keys.failed'), variant: 'destructive' });
        if (kind === 'gone') navigate(ROUTES.mypage.cloud.manage, { replace: true });
    };

    const onIssue = async (body: CloudGrantBody): Promise<boolean> => {
        try {
            await issue.mutateAsync(body);
            return true;
        } catch (error) {
            toastError(error);
            return false;
        }
    };

    const onSave = async (access: GrantAccess): Promise<boolean> => {
        if (!editing) return false;
        try {
            await update.mutateAsync({ grantId: editing.id, ...access });
            toast({ title: t('mypage.cloudManage.keys.edit.saved') });
            return true;
        } catch (error) {
            toastError(error);
            return false;
        }
    };

    const onRevoke = async () => {
        if (!revokeTarget) return;
        try {
            await revoke.mutateAsync(revokeTarget);
            toast({ title: t('mypage.cloudManage.keys.revoked') });
        } catch (error) {
            toastError(error);
        } finally {
            setRevokeTarget(undefined);
        }
    };

    const renderMember = (member: CloudMember) => {
        const keys = activeKeys.filter(item => item.userId === member.userId);
        return (
            <MenuCard key={member.userId} className="px-0">
                <div className="flex items-center justify-between gap-3 border-b border-border px-4 pb-3 pt-1">
                    <div className="flex min-w-0 flex-col">
                        <span className="break-words text-[16px] font-semibold text-foreground">
                            {memberName(member.userId)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                            {t(`mypage.cloudManage.keys.role.${member.role}`)} ·{' '}
                            {t('mypage.cloudManage.keys.keyCount', { count: keys.length })}
                        </span>
                    </div>
                    {canIssue && (
                        <Button size="sm" variant="outline" onClick={() => setIssueFor(member.userId)}>
                            {t('mypage.cloudManage.keys.issueTo')}
                        </Button>
                    )}
                </div>
                {keys.length === 0 ? (
                    <p className="px-4 py-3 text-sm text-muted-foreground">
                        {t('mypage.cloudManage.keys.memberNoKey')}
                    </p>
                ) : (
                    <div className="divide-y divide-border">
                        {keys.map(item => (
                            <GrantKeyItem
                                key={item.id}
                                grant={item}
                                access={accessOf(item)}
                                onEdit={isOwnerId(item.userId) ? undefined : () => setEditing(item)}
                                onRevoke={() => setRevokeTarget({ grantId: item.id })}
                            />
                        ))}
                    </div>
                )}
            </MenuCard>
        );
    };

    const orphanKeys = activeKeys.filter(item => !memberList.some(member => member.userId === item.userId));

    const body = () => {
        if (grants.isLoading || members.isLoading) {
            return (
                <div className="flex justify-center pt-20">
                    <IconSpinner className="size-6 animate-spin text-muted-foreground" />
                </div>
            );
        }
        if (grants.isError || members.isError || !policy) {
            return (
                <div className="flex flex-col items-center gap-3 px-4 pt-16 text-center">
                    <p className="text-[15px] text-muted-foreground">{t('mypage.cloudManage.keys.failed')}</p>
                    <Button
                        variant="outline"
                        onClick={() => {
                            void grants.refetch();
                            void members.refetch();
                        }}
                    >
                        {t('mypage.cloudManage.retry')}
                    </Button>
                </div>
            );
        }
        return (
            <div className="flex flex-col gap-4 px-4">
                <p className="text-sm text-muted-foreground">{t('mypage.cloudManage.keys.intro')}</p>
                {!policy.enabled && (
                    <p className="rounded-lg bg-muted px-3 py-3 text-sm text-foreground">
                        {t('mypage.cloudManage.keys.disabled')}
                    </p>
                )}
                {policy.enabled && isLimitReached && (
                    <p className="rounded-lg bg-muted px-3 py-3 text-sm text-foreground">
                        {t('mypage.cloudManage.keys.limitReached')}
                    </p>
                )}
                <div className="flex items-baseline justify-between">
                    <SectionLabel title={t('mypage.cloudManage.keys.membersTitle', { count: memberList.length })} />
                    <span className="shrink-0 text-sm text-muted-foreground">
                        {t('mypage.cloudManage.keys.count', { active: policy.active, max: policy.maxActive })}
                    </span>
                </div>
                {memberList.map(renderMember)}
                {hasAppList && (
                    <>
                        <SectionLabel title={t('mypage.cloudManage.keys.apps.title', { count: appList.length })} />
                        <p className="-mt-2 px-4 text-sm text-muted-foreground">
                            {t('mypage.cloudManage.keys.apps.description')}
                        </p>
                        <MenuCard className="px-0">
                            {appList.length === 0 ? (
                                <p className="px-4 py-3 text-sm text-muted-foreground">
                                    {t('mypage.cloudManage.keys.apps.empty')}
                                </p>
                            ) : (
                                <div className="divide-y divide-border">
                                    {appList.map(item => (
                                        <div
                                            key={item.name}
                                            className="flex items-baseline justify-between gap-3 px-4 py-3"
                                        >
                                            <span className="min-w-0 break-all font-mono text-[14px] text-foreground">
                                                {item.name}
                                            </span>
                                            <span className="shrink-0 text-sm text-muted-foreground">
                                                {item.ownerId
                                                    ? t('mypage.cloudManage.keys.apps.owner', {
                                                          name: memberName(item.ownerId),
                                                      })
                                                    : t('mypage.cloudManage.keys.apps.noOwner')}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </MenuCard>
                    </>
                )}
                {orphanKeys.length > 0 && (
                    <MenuCard className="px-0">
                        <div className="divide-y divide-border">
                            {orphanKeys.map(item => (
                                <GrantKeyItem
                                    key={item.id}
                                    grant={item}
                                    holderName={memberName(item.userId)}
                                    onRevoke={() => setRevokeTarget({ grantId: item.id })}
                                />
                            ))}
                        </div>
                    </MenuCard>
                )}
                {endedKeys.length > 0 && (
                    <>
                        <SectionLabel title={t('mypage.cloudManage.keys.endedTitle', { count: endedKeys.length })} />
                        <p className="-mt-2 px-4 text-sm text-muted-foreground">
                            {t('mypage.cloudManage.keys.endedDescription')}
                        </p>
                        <MenuCard className="px-0">
                            <div className="divide-y divide-border">
                                {endedKeys.map(item => (
                                    <GrantKeyItem key={item.id} grant={item} holderName={memberName(item.userId)} />
                                ))}
                            </div>
                        </MenuCard>
                    </>
                )}
                {activeKeys.length > 0 && (
                    <Button variant="outline" className="text-destructive" onClick={() => setRevokeTarget({ all: 1 })}>
                        {t('mypage.cloudManage.keys.revokeAll')}
                    </Button>
                )}
            </div>
        );
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t('mypage.cloudManage.hub.keys')} />
            </div>
            <div className="flex flex-col gap-6 pb-8 pt-6">
                {cloudName && <CloudIdentity name={cloudName} />}
                {body()}
            </div>
            <IssueGrantSheet
                isOpen={!!issueFor}
                onClose={() => setIssueFor(undefined)}
                members={memberList}
                apps={appList}
                myUserId={myUserId}
                initialUserId={issueFor}
                isPending={issue.isPending}
                onIssue={onIssue}
            />
            <EditGrantSheet
                grant={editing}
                holderName={editing ? memberName(editing.userId) : ''}
                holderIsOwner={editing ? isOwnerId(editing.userId) : false}
                apps={appList}
                isPending={update.isPending}
                onClose={() => setEditing(undefined)}
                onSave={onSave}
            />
            <ConfirmDialog
                open={!!revokeTarget}
                onOpenChange={open => !open && setRevokeTarget(undefined)}
                title={
                    revokeTarget && 'all' in revokeTarget
                        ? t('mypage.cloudManage.keys.revokeAllConfirm')
                        : t('mypage.cloudManage.keys.revokeConfirm')
                }
                confirmLabel={t('mypage.cloudManage.keys.revoke')}
                onConfirm={() => void onRevoke()}
                isPending={revoke.isPending}
                closeOnConfirm={false}
            />
            <SafeAreaBottomSpacer />
        </div>
    );
};
