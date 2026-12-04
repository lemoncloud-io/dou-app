import { useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@chatic/design-system-primitives/components/ui/button';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetTitle,
} from '@chatic/design-system-primitives/components/ui/sheet';

import type { CloudGrantView, CloudApp, GrantAccess } from '../lib/cloudGrants';
import { AppPermsEditor } from './AppPermsEditor';

interface EditGrantSheetProps {
    grant?: CloudGrantView;
    holderName: string;
    holderIsOwner: boolean;
    apps: CloudApp[];
    isPending: boolean;
    onClose: () => void;
    onSave: (access: GrantAccess) => Promise<boolean>;
}

const accessOf = (grant: CloudGrantView | undefined): GrantAccess => ({
    canCreateApps: !!grant?.canCreateApps,
    apps: grant?.apps ?? [],
});

export const EditGrantSheet = ({
    grant,
    holderName,
    holderIsOwner,
    apps,
    isPending,
    onClose,
    onSave,
}: EditGrantSheetProps) => {
    const { t } = useTranslation();
    const [access, setAccess] = useState<GrantAccess>(() => accessOf(grant));
    const [shownGrant, setShownGrant] = useState(grant);

    if (grant !== shownGrant) {
        setShownGrant(grant);
        if (grant) setAccess(accessOf(grant));
    }

    const save = async () => {
        if (await onSave(access)) onClose();
    };

    return (
        <Sheet open={!!grant} onOpenChange={open => !open && onClose()}>
            <SheetContent
                side="bottom"
                className="flex max-h-[90vh] flex-col rounded-t-2xl p-0 pb-safe-bottom"
                hideClose
            >
                <div className="flex min-h-[48px] items-center justify-between border-b border-border px-4 py-3">
                    <SheetTitle className="text-lg font-semibold text-foreground">
                        {t('mypage.cloudManage.keys.edit.title')}
                    </SheetTitle>
                    <button onClick={onClose} className="p-1" aria-label={t('common.close')}>
                        <X size={24} className="text-muted-foreground" />
                    </button>
                </div>
                <SheetDescription className="sr-only">{t('mypage.cloudManage.keys.edit.title')}</SheetDescription>
                <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5">
                    <p className="text-[15px] text-foreground">
                        {grant?.name ?? t('mypage.cloudManage.keys.unnamed')} · {holderName}
                    </p>
                    <AppPermsEditor
                        apps={apps}
                        holderId={grant?.userId ?? ''}
                        holderName={holderName}
                        holderIsOwner={holderIsOwner}
                        value={access}
                        onChange={setAccess}
                    />
                    <p className="text-sm text-muted-foreground">{t('mypage.cloudManage.keys.edit.note')}</p>
                    <Button onClick={() => void save()} disabled={isPending || holderIsOwner}>
                        {t('mypage.cloudManage.keys.edit.save')}
                    </Button>
                </div>
            </SheetContent>
        </Sheet>
    );
};
