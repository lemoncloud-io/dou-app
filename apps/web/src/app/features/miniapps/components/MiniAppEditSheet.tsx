import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { miniAppSaveProblemOf, type DomainMiniApp } from '@chatic/runtime-react';
import { checkMiniAppLink, MINI_APP_LINK_NAME_MAX } from '@chatic/mini-app-protocol';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { Button, Switch, TextField } from '@chatic/design-system-components-mobile';
import { AlertDialog, BottomSheet } from '@chatic/design-system-patterns-mobile';

import { saveErrorOf, saveErrorOfProblem, type MiniAppSaveError } from '../utils/saveError';

export interface MiniAppEditPatch {
    name?: string;
    enabled?: boolean;
}

interface FormProps {
    onClose: () => void;
    onSave: (target: DomainMiniApp, patch: MiniAppEditPatch) => Promise<unknown>;
    onRemove: (target: DomainMiniApp) => Promise<unknown>;
}

export const MiniAppEditSheet = ({ editing, ...props }: { editing: DomainMiniApp | null } & FormProps) => {
    const { t } = useTranslation();
    const [shown, setShown] = useState<DomainMiniApp | null>(null);
    if (editing !== null && editing !== shown) setShown(editing);
    const target = editing ?? shown;
    return (
        <BottomSheet
            open={editing !== null}
            onOpenChange={next => !next && props.onClose()}
            title={t('miniApps.edit.title')}
            description={t('miniApps.sheet.description')}
            closeLabel={t('common.close')}
        >
            {target && <EditForm key={target.id} target={target} {...props} />}
        </BottomSheet>
    );
};

const EditForm = ({ target, onClose, onSave, onRemove }: { target: DomainMiniApp } & FormProps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const held = target.status === 'held';
    const [name, setName] = useState(target.name);
    const [enabled, setEnabled] = useState(target.enabled);
    const [error, setError] = useState<MiniAppSaveError | null>(null);
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(false);

    const save = async (event: React.FormEvent) => {
        event.preventDefault();
        if (busy) return;
        const problem = checkMiniAppLink(name, target.url);
        if (problem === 'nameMissing' || problem === 'nameTooLong') {
            setError(saveErrorOfProblem(problem));
            return;
        }
        const patch: MiniAppEditPatch = {};
        if (name.trim() !== target.name) patch.name = name.trim();
        if (!held && enabled !== target.enabled) patch.enabled = enabled;
        if (Object.keys(patch).length > 0) {
            setBusy(true);
            try {
                await onSave(target, patch);
            } catch (failure) {
                setError(saveErrorOf(failure));
                setBusy(false);
                return;
            }
            setBusy(false);
        }
        toast({ title: t('miniApps.sheet.saved') });
        onClose();
    };

    const remove = async () => {
        if (busy) return;
        setBusy(true);
        try {
            await onRemove(target);
        } catch (failure) {
            setBusy(false);
            const refused = miniAppSaveProblemOf(failure) === 'notAllowed';
            toast({
                title: t(refused ? 'miniApps.error.notAllowed' : 'miniApps.sheet.removeFailed'),
                variant: 'destructive',
            });
            return;
        }
        setBusy(false);
        toast({ title: t('miniApps.sheet.removed') });
        onClose();
    };

    return (
        <form onSubmit={save} className="flex flex-col gap-4 pb-5 pt-2">
            {held && (
                <p
                    role="note"
                    className="mx-4 rounded-lg bg-destructive/10 px-3.5 py-3 text-footnote leading-[1.5] text-destructive"
                >
                    {t('miniApps.sheet.heldNotice')}
                </p>
            )}
            <TextField
                id="mini-app-edit-name"
                label={t('miniApps.register.nameLabel')}
                value={name}
                onChange={next => {
                    setName(next);
                    setError(null);
                }}
                maxLength={MINI_APP_LINK_NAME_MAX}
                enforceMaxLength={false}
                error={error?.field === 'name' ? t(error.key, error.values) : undefined}
            />
            <TextField
                id="mini-app-edit-url"
                label={t('miniApps.register.urlLabel')}
                value={target.url}
                onChange={() => undefined}
                disabled
                description={t('miniApps.edit.urlLocked')}
                error={error?.field === 'url' ? t(error.key, error.values) : undefined}
            />
            <div className="flex min-h-[52px] items-center gap-3 px-4">
                <span className="flex flex-1 flex-col gap-0.5">
                    <span className={held ? 'text-body text-muted-foreground' : 'text-body text-foreground'}>
                        {t('miniApps.sheet.visible')}
                    </span>
                    <span className="text-caption text-muted-foreground">
                        {t(held ? 'miniApps.sheet.visibleHintHeld' : 'miniApps.sheet.visibleHintEdit')}
                    </span>
                </span>
                <Switch
                    checked={held ? false : enabled}
                    onCheckedChange={setEnabled}
                    disabled={held}
                    label={t('miniApps.sheet.visible')}
                />
            </div>
            <div className="flex flex-col gap-1 px-4">
                <Button type="submit" fullWidth disabled={busy}>
                    {t('miniApps.edit.save')}
                </Button>
                <Button
                    type="button"
                    variant="ghost"
                    fullWidth
                    className="text-destructive"
                    disabled={busy}
                    onClick={() => setConfirming(true)}
                >
                    {t('miniApps.sheet.remove')}
                </Button>
            </div>
            <AlertDialog
                open={confirming}
                onOpenChange={setConfirming}
                title={t('miniApps.edit.remove.title', { name: target.name })}
                description={t('miniApps.edit.remove.body')}
                cancelLabel={t('common.cancel')}
                confirmLabel={t('miniApps.edit.remove.confirm')}
                destructive
                onConfirm={() => void remove()}
            />
        </form>
    );
};
