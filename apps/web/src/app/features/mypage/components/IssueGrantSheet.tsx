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
import { ALL_ACCESS, EMPTY_ACCESS, hasAccess } from '../lib/cloudGrants';
import type { CloudGrantBody, CloudMember, GrantAccess, GrantDays } from '../lib/cloudGrants';
import { AppPermsEditor } from './AppPermsEditor';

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
    myUserId: string;
    initialUserId?: string;
    allowedDays: (number | null)[];
    isPending: boolean;
    onIssue: (body: CloudGrantBody) => Promise<boolean>;
}

export const IssueGrantSheet = ({
    isOpen,
    onClose,
    members,
    myUserId,
    initialUserId,
    allowedDays,
    isPending,
    onIssue,
}: IssueGrantSheetProps) => {
    const { t } = useTranslation();
    const [step, setStep] = useState<Step>('pick');
    const [pickedDays, setDays] = useState<GrantDays>(7);
    const dayOptions = DAY_OPTIONS.filter(option => allowedDays.includes(option.value));
    const days = dayOptions.some(option => option.value === pickedDays) ? pickedDays : dayOptions[0]?.value;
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
    const canNext = hasAccess(sentAccess) && days !== undefined;

    const close = () => {
        onClose();
        setStep('pick');
        setDays(7);
        setName('');
        setPickedUserId(undefined);
        setAccess(EMPTY_ACCESS);
    };

    const issue = async () => {
        if (days === undefined) return;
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
                        <SheetTitle className="text-heading leading-7 font-semibold text-foreground">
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
                            <p className="whitespace-pre-line text-callout text-foreground">
                                {t('mypage.cloudManage.keys.issue.connectHint', { user: userLabel })}
                            </p>
                            <Button onClick={close}>{t('common.confirm')}</Button>
                        </div>
                    ) : (
                        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5">
                            <section className="flex flex-col gap-2">
                                <span className="text-footnote leading-5 text-muted-foreground">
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
                                                userId === member.userId ? 'bg-primary/10' : 'active:bg-muted'
                                            )}
                                        >
                                            <span className="flex flex-col">
                                                <span className="text-callout text-foreground">
                                                    {memberLabel(member)}
                                                </span>
                                                <span className="text-tiny leading-4 text-muted-foreground">
                                                    {t(`mypage.cloudManage.keys.role.${member.role}`)}
                                                </span>
                                            </span>
                                            {userId === member.userId && <Check size={20} className="text-primary" />}
                                        </button>
                                    ))}
                                </div>
                            </section>
                            <section className="flex flex-col gap-2">
                                <span className="text-footnote leading-5 text-muted-foreground">
                                    {t('mypage.cloudManage.keys.access.title')}
                                </span>
                                <AppPermsEditor holderIsOwner={holderIsOwner} value={access} onChange={setAccess} />
                            </section>
                            <section className="flex flex-col gap-2">
                                <span className="text-footnote leading-5 text-muted-foreground">
                                    {t('mypage.cloudManage.keys.issue.lifetime')}
                                </span>
                                <div className="grid grid-cols-3 gap-2">
                                    {dayOptions.map(option => (
                                        <button
                                            key={String(option.value)}
                                            onClick={() => setDays(option.value)}
                                            className={cn(
                                                'rounded-lg border px-2 py-3 text-footnote transition-colors',
                                                days === option.value
                                                    ? 'border-primary bg-primary/10 text-foreground'
                                                    : 'border-border text-muted-foreground active:bg-muted'
                                            )}
                                        >
                                            {t(option.labelKey)}
                                        </button>
                                    ))}
                                </div>
                                {days === null && (
                                    <p className="text-footnote leading-5 text-destructive">
                                        {t('mypage.cloudManage.keys.issue.noExpiryNote')}
                                    </p>
                                )}
                            </section>
                            <section className="flex flex-col gap-2">
                                <span className="text-footnote leading-5 text-muted-foreground">
                                    {t('mypage.cloudManage.keys.issue.name')}
                                </span>
                                <Input
                                    className="rounded-md"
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
