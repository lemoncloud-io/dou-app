import { useTranslation } from 'react-i18next';

import { Button } from '@chatic/design-system-components-mobile';
import { BottomSheet } from '@chatic/design-system-patterns-mobile';

import type { SignInMethod } from '../lib/signInMethods';

export type AttachPhase = 'before' | 'done' | 'blocked';

interface SignInAttachSheetProps {
    method: SignInMethod;
    phase: AttachPhase;
    attached: readonly SignInMethod[];
    busy?: boolean;
    onContinue: () => void;
    onSwitch?: () => void;
    onClose: () => void;
}

export const SignInAttachSheet = ({
    method,
    phase,
    attached,
    busy = false,
    onContinue,
    onSwitch,
    onClose,
}: SignInAttachSheetProps) => {
    const { t } = useTranslation();
    const name = t(`mypage.accountScreens.signIns.method.${method}`);
    const k = (key: string) => `mypage.accountScreens.attach.${key}`;

    const title =
        phase === 'before'
            ? t(k(`beforeTitle.${method}`))
            : phase === 'done'
              ? t(k('doneTitle'), { method: name })
              : t(k(`blockedTitle.${method}`));

    const body =
        phase === 'before'
            ? t(k('beforeBody'), { method: name })
            : phase === 'blocked'
              ? t(k('blockedBody'), { method: name })
              : null;

    const note =
        phase === 'before'
            ? t(k('beforeNote'))
            : phase === 'done'
              ? t(k('doneNote'), {
                    methods: attached.map(m => t(`mypage.accountScreens.signIns.method.${m}`)).join(', '),
                })
              : t(k('blockedNote'));

    const primary =
        phase === 'before'
            ? { label: t(k('continue'), { method: name }), onClick: onContinue }
            : phase === 'done'
              ? { label: t('common.confirm'), onClick: onClose }
              : { label: t(k('keep')), onClick: onClose };

    const secondary =
        phase === 'before'
            ? { label: t('common.cancel'), onClick: onClose }
            : phase === 'blocked' && onSwitch
              ? { label: t(k('switch'), { method: name }), onClick: onSwitch }
              : null;

    return (
        <BottomSheet
            open
            onOpenChange={value => !value && !busy && onClose()}
            title={title}
            description={body ?? note}
            onClose={busy ? undefined : onClose}
            closeLabel={t('common.close')}
            footer={
                <div className="flex flex-col gap-1 px-4 pb-4 pt-5">
                    <Button size="lg" fullWidth loading={busy} onClick={primary.onClick}>
                        {primary.label}
                    </Button>
                    {secondary && (
                        <Button variant="ghost" size="md" fullWidth disabled={busy} onClick={secondary.onClick}>
                            {secondary.label}
                        </Button>
                    )}
                </div>
            }
        >
            <div className="flex flex-col gap-3 px-4 pt-2" data-testid={`sign-in-attach-${phase}`}>
                {body && <p className="break-keep text-footnote leading-[21px] text-muted-foreground">{body}</p>}
                <p
                    className={
                        phase === 'done'
                            ? 'break-keep text-caption leading-[19px] text-muted-foreground'
                            : 'break-keep text-caption font-medium leading-[19px] text-destructive'
                    }
                >
                    {note}
                </p>
                {phase === 'blocked' && (
                    <p
                        role="note"
                        className="break-keep rounded-md bg-foreground px-3 py-2.5 text-tiny leading-[18px] text-background"
                    >
                        {t(k('blockedTip'))}
                    </p>
                )}
            </div>
        </BottomSheet>
    );
};
