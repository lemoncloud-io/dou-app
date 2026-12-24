import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { Button, cn } from '@chatic/design-system-primitives';
import { useCopyToClipboard } from '@chatic/design-system-components-desktop';

import { COPIED_RESET_MS, CopyStatusIcon, CopyStatusText } from '../../../shared';

const Collapse = ({ show, children }: { show: boolean; children: ReactNode }) => (
    <div
        inert={!show || undefined}
        aria-hidden={!show || undefined}
        className={cn(
            'grid transition-[grid-template-rows,opacity] duration-base ease-emphasized',
            show ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        )}
    >
        <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
);

export const WorkEmailRow = ({ onRegister }: { onRegister: () => void }) => {
    const { t } = useTranslation();
    const { status, email, retry } = runtime.data.useMyWorkEmail();
    const [copied, copy] = useCopyToClipboard(COPIED_RESET_MS);
    const [shown, setShown] = useState(email);
    if (email && email !== shown) setShown(email);

    if (status === 'unavailable') return null;

    const row = 'flex min-h-[72px] items-center justify-between gap-3 px-5 py-3';
    const label = <span className="text-overline uppercase text-muted-foreground">{t('profile.workEmail')}</span>;

    return (
        <div className="border-t border-border">
            {status === 'ready' ? (
                <>
                    <Collapse show={!email}>
                        <div className={row}>
                            <div className="flex min-w-0 flex-col gap-1">
                                {label}
                                <span className="break-keep text-caption text-muted-foreground">
                                    {t('profile.workEmail.audience')}
                                </span>
                            </div>
                            <Button variant="outline" size="sm" className="shrink-0" onClick={onRegister}>
                                {t('profile.workEmail.register')}
                            </Button>
                        </div>
                    </Collapse>
                    <Collapse show={!!email}>
                        <div className={row}>
                            <div className="flex min-w-0 flex-col gap-1">
                                {label}
                                <span className="select-text break-all text-callout text-foreground">{shown}</span>
                                <span className="break-keep text-caption text-muted-foreground">
                                    {t('profile.workEmail.audience')}
                                </span>
                            </div>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="shrink-0 gap-1.5"
                                aria-label={t('profile.workEmail.copy')}
                                onClick={() => copy(email)}
                            >
                                <CopyStatusIcon copied={copied} />
                                <CopyStatusText copied={copied} idle={t('profile.copy')} done={t('profile.copied')} />
                            </Button>
                        </div>
                    </Collapse>
                    <span role="status" className="sr-only">
                        {copied ? t('profile.workEmail.copied') : ''}
                    </span>
                </>
            ) : (
                <div className={row} role="status">
                    <div className="flex min-w-0 flex-col gap-1">
                        {label}
                        <span className="text-caption text-muted-foreground">
                            {t(status === 'error' ? 'profile.workEmail.loadFailed' : 'chat.loading')}
                        </span>
                    </div>
                    {status === 'error' && (
                        <Button variant="outline" size="sm" className="shrink-0" onClick={retry}>
                            {t('profile.workEmail.retry')}
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
};
