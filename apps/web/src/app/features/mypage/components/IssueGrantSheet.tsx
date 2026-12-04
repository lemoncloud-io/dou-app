import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { Button } from '@chatic/design-system-primitives/components/ui/button';
import { Input } from '@chatic/design-system-primitives/components/ui/input';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetTitle,
} from '@chatic/design-system-primitives/components/ui/sheet';

import { ConfirmDialog } from '../../channels/components/ConfirmDialog';
import { ALL_ACCESS } from '../lib/cloudGrants';
import type { CloudGrantBody, CloudApp, CloudMember, GrantAccess, GrantDays } from '../lib/cloudGrants';
import { AppPermsEditor } from './AppPermsEditor';

const EMPTY_ACCESS: GrantAccess = { canCreateApps: false, apps: [] };

const NAME_MAX = 40;
const DAY_OPTIONS: { value: GrantDays; labelKey: string }[] = [
    { value: 7, labelKey: 'mypage.cloudManage.keys.issue.days7' },
    { value: 90, labelKey: 'mypage.cloudManage.keys.issue.days90' },
    { value: null, labelKey: 'mypage.cloudManage.keys.value.noExpiry' },
];

type Step = 'pick' | 'confirm' | 'done';

interface IssueGrantSheetProps {
    isOpen: boolean;
    onClose: () => void;
    members: CloudMember[];
    apps: CloudApp[];
    myUserId: string;
    initialUserId?: string;
    isPending: boolean;
    onIssue: (body: CloudGrantBody) => Promise<boolean>;
}

export const IssueGrantSheet = ({
    isOpen,
    onClose,
    members,
    apps,
    myUserId,
    initialUserId,
    isPending,
    onIssue,
}: IssueGrantSheetProps) => {
    const { t } = useTranslation();
    const [step, setStep] = useState<Step>('pick');
    const [days, setDays] = useState<GrantDays>(7);
    const [name, setName] = useState('');
    const [pickedUserId, setPickedUserId] = useState<string>();
    const [access, setAccess] = useState<GrantAccess>(EMPTY_ACCESS);
    const userId = pickedUserId ?? initialUserId ?? myUserId;
    const memberLabel = (member: CloudMember | undefined): string =>
        !member
            ? ''
            : member.userId === myUserId
              ? t('mypage.cloudManage.keys.memberMe', { name: member.name })
              : member.name;
    const userLabel = memberLabel(members.find(member => member.userId === userId));
    const holderIsOwner = members.find(member => member.userId === userId)?.role === 'owner';
    const sentAccess = holderIsOwner ? ALL_ACCESS : access;
    const canNext = sentAccess.canCreateApps || sentAccess.apps.length > 0;

    const close = () => {
        onClose();
        setStep('pick');
        setDays(7);
        setName('');
        setPickedUserId(undefined);
        setAccess(EMPTY_ACCESS);
    };

    const issue = async () => {
        const ok = await onIssue({ userId, days, name: name.trim() || undefined, ...sentAccess });
        setStep(ok ? 'done' : 'pick');
    };

    return (
        <>
            <Sheet open={isOpen && step !== 'confirm'} onOpenChange={open => !open && close()}>
                <SheetContent
                    side="bottom"
                    className="flex max-h-[90vh] flex-col rounded-t-2xl p-0 pb-safe-bottom"
                    hideClose
                >
                    <div className="flex min-h-[48px] items-center justify-between border-b border-border px-4 py-3">
                        <SheetTitle className="text-lg font-semibold text-foreground">
                            {step === 'done'
                                ? t('mypage.cloudManage.keys.issue.done')
                                : t('mypage.cloudManage.keys.create')}
                        </SheetTitle>
                        <button onClick={close} className="p-1" aria-label={t('common.close')}>
                            <X size={24} className="text-muted-foreground" />
                        </button>
                    </div>
                    <SheetDescription className="sr-only">{t('mypage.cloudManage.keys.create')}</SheetDescription>
                    {step === 'done' ? (
                        <div className="flex flex-col gap-4 px-5 py-5">
                            <p className="whitespace-pre-line text-[15px] text-foreground">
                                {t('mypage.cloudManage.keys.issue.connectHint', { user: userLabel })}
                            </p>
                            <Button onClick={close}>{t('common.confirm')}</Button>
                        </div>
                    ) : (
                        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5">
                            <section className="flex flex-col gap-2">
                                <span className="text-sm text-description">
                                    {t('mypage.cloudManage.keys.issue.user')}
                                </span>
                                <div className="flex flex-col gap-1">
                                    {members.map(member => (
                                        <button
                                            key={member.userId}
                                            onClick={() => {
                                                setPickedUserId(member.userId);
                                                setAccess(EMPTY_ACCESS);
                                            }}
                                            className={cn(
                                                'flex items-center justify-between rounded-lg px-3 py-3 text-left transition-colors',
                                                userId === member.userId ? 'bg-accent/10' : 'active:bg-muted'
                                            )}
                                        >
                                            <span className="flex flex-col">
                                                <span className="text-[15px] text-foreground">
                                                    {memberLabel(member)}
                                                </span>
                                                <span className="text-xs text-muted-foreground">
                                                    {t(`mypage.cloudManage.keys.role.${member.role}`)}
                                                </span>
                                            </span>
                                            {userId === member.userId && <Check size={20} className="text-primary" />}
                                        </button>
                                    ))}
                                </div>
                            </section>
                            <section className="flex flex-col gap-2">
                                <span className="text-sm text-description">
                                    {t('mypage.cloudManage.keys.access.title')}
                                </span>
                                <AppPermsEditor
                                    apps={apps}
                                    holderId={userId}
                                    holderName={members.find(member => member.userId === userId)?.name}
                                    holderIsOwner={holderIsOwner}
                                    value={access}
                                    onChange={setAccess}
                                />
                            </section>
                            <section className="flex flex-col gap-2">
                                <span className="text-sm text-description">
                                    {t('mypage.cloudManage.keys.issue.lifetime')}
                                </span>
                                <div className="grid grid-cols-3 gap-2">
                                    {DAY_OPTIONS.map(option => (
                                        <button
                                            key={String(option.value)}
                                            onClick={() => setDays(option.value)}
                                            className={cn(
                                                'rounded-lg border px-2 py-3 text-[14px] transition-colors',
                                                days === option.value
                                                    ? 'border-primary bg-accent/10 text-foreground'
                                                    : 'border-border text-muted-foreground active:bg-muted'
                                            )}
                                        >
                                            {t(option.labelKey)}
                                        </button>
                                    ))}
                                </div>
                                {days === null && (
                                    <p className="text-sm text-destructive">
                                        {t('mypage.cloudManage.keys.issue.noExpiryNote')}
                                    </p>
                                )}
                            </section>
                            <section className="flex flex-col gap-2">
                                <span className="text-sm text-description">
                                    {t('mypage.cloudManage.keys.issue.name')}
                                </span>
                                <Input
                                    value={name}
                                    maxLength={NAME_MAX}
                                    placeholder={t('mypage.cloudManage.keys.issue.namePlaceholder')}
                                    onChange={event => setName(event.target.value)}
                                />
                            </section>
                            <Button onClick={() => setStep('confirm')} disabled={!canNext}>
                                {t('mypage.cloudManage.keys.issue.next')}
                            </Button>
                        </div>
                    )}
                </SheetContent>
            </Sheet>
            <ConfirmDialog
                open={isOpen && step === 'confirm'}
                onOpenChange={open => !open && setStep('pick')}
                title={t('mypage.cloudManage.keys.issue.confirmTitle')}
                description={
                    days === null
                        ? t('mypage.cloudManage.keys.issue.confirmBodyNoExpiry', { user: userLabel })
                        : t('mypage.cloudManage.keys.issue.confirmBody', { user: userLabel, count: days })
                }
                confirmLabel={t('mypage.cloudManage.keys.issue.submit')}
                onConfirm={() => void issue()}
                isPending={isPending}
                variant="warning"
                closeOnConfirm={false}
            />
        </>
    );
};
