import { useState } from 'react';

import { logger } from '@chatic/bridges';
import { Badge } from '@chatic/design-system-primitives/components/ui/badge';
import { Button } from '@chatic/design-system-primitives/components/ui/button';
import { Input } from '@chatic/design-system-primitives/components/ui/input';
import { Label } from '@chatic/design-system-primitives/components/ui/label';
import { Switch } from '@chatic/design-system-primitives/components/ui/switch';
import { Textarea } from '@chatic/design-system-primitives/components/ui/textarea';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@chatic/design-system-primitives/components/ui/alert-dialog';

import { useProductPlans, useUpdateMembershipByAdmin } from '../api/membershipsQuery';
import {
    buildOverrideBody,
    dayOffsetInput,
    describeOverride,
    emptyOverrideForm,
    shouldSendAuto,
    toEpochEndOfDay,
    validateOverrideForm,
    type BlockStatus,
    type OverrideFormState,
    type OverrideMode,
} from '../lib/overrideForm';
import { describeTargetServer, targetEndpointFor, type RelayStage } from '../lib/targetServer';

import type { MembershipView } from '@lemoncloud/chatic-backend-api';
import type { JSX } from 'react';

interface OverridePanelProps {
    membership: MembershipView;
    onDone: (updated: MembershipView) => void;
    stage: RelayStage;
}

const UNTIL_PRESETS: { label: string; days: number }[] = [
    { label: '7d', days: 7 },
    { label: '30d', days: 30 },
    { label: '90d', days: 90 },
    { label: '1y', days: 365 },
];

const MODE_LABEL: Record<OverrideMode, string> = {
    grant: 'Grant',
    block: 'Block',
    release: 'Release',
};

export const OverridePanel = ({ membership, onDone, stage }: OverridePanelProps): JSX.Element => {
    const [form, setForm] = useState<OverrideFormState>(emptyOverrideForm);
    const [confirming, setConfirming] = useState(false);
    const [failure, setFailure] = useState<string | null>(null);
    const { data: plans } = useProductPlans();
    const { mutateAsync, isPending } = useUpdateMembershipByAdmin();

    const userId = membership.userId ?? '';
    const target = describeTargetServer(targetEndpointFor(stage));
    const now = Date.now();
    const errors = validateOverrideForm(form, now);
    const untilAt = toEpochEndOfDay(form.until);
    const untilPreview = untilAt === undefined ? '' : new Date(untilAt).toLocaleDateString();
    const summary = describeOverride(form, membership);
    const patch = (over: Partial<OverrideFormState>) => setForm(prev => ({ ...prev, ...over }));

    const submit = async () => {
        setFailure(null);
        try {
            const updated = await mutateAsync({
                userId,
                body: buildOverrideBody(form),
                auto: shouldSendAuto(form),
                stage,
            });
            setConfirming(false);
            setForm(emptyOverrideForm());
            onDone(updated);
        } catch (error) {
            logger.error('GLOBAL', '[OverridePanel] admin override failed', { error, userId });
            setFailure(error instanceof Error ? error.message : 'The request failed.');
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex gap-1.5">
                {(Object.keys(MODE_LABEL) as OverrideMode[]).map(mode => (
                    <Button
                        key={mode}
                        size="sm"
                        variant={form.mode === mode ? 'default' : 'outline'}
                        onClick={() => patch({ mode })}
                    >
                        {MODE_LABEL[mode]}
                    </Button>
                ))}
            </div>

            {form.mode === 'block' && (
                <div className="space-y-1.5">
                    <Label>Block status</Label>
                    <div className="flex gap-1.5">
                        {(['expired', 'canceled'] as BlockStatus[]).map(status => (
                            <Button
                                key={status}
                                size="sm"
                                variant={form.blockStatus === status ? 'secondary' : 'outline'}
                                onClick={() => patch({ blockStatus: status })}
                            >
                                {status}
                            </Button>
                        ))}
                    </div>
                </div>
            )}

            {form.mode !== 'release' && (
                <div className="space-y-1.5">
                    <Label htmlFor="override-until">Expires on</Label>
                    <Input
                        id="override-until"
                        type="date"
                        className="h-9 px-3 py-0 text-sm"
                        min={dayOffsetInput(0, now)}
                        value={form.until}
                        onChange={event => patch({ until: event.target.value })}
                    />
                    <div className="flex flex-wrap gap-1.5">
                        {UNTIL_PRESETS.map(preset => {
                            const value = dayOffsetInput(preset.days, now);
                            return (
                                <Button
                                    key={preset.days}
                                    size="sm"
                                    variant={form.until === value ? 'secondary' : 'outline'}
                                    onClick={() => patch({ until: value })}
                                >
                                    {preset.label}
                                </Button>
                            );
                        })}
                        <Button
                            size="sm"
                            variant={form.until ? 'outline' : 'secondary'}
                            onClick={() => patch({ until: '' })}
                        >
                            Indefinite
                        </Button>
                    </div>
                    <p className="text-muted-foreground text-xs">
                        {untilPreview
                            ? `Valid through ${untilPreview}.`
                            : 'Indefinite. Stays in effect until released.'}
                    </p>
                </div>
            )}

            {form.mode === 'grant' && (
                <div className="space-y-1.5">
                    <Label htmlFor="override-product">Grade</Label>
                    <select
                        id="override-product"
                        className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                        value={form.productId}
                        onChange={event => patch({ productId: event.target.value })}
                    >
                        <option value="">Leave unchanged</option>
                        {(plans?.list ?? []).map(plan => (
                            <option key={plan.id} value={plan.id}>
                                {plan.id} {plan.maxClouds ? `(max ${plan.maxClouds})` : ''}
                            </option>
                        ))}
                    </select>
                </div>
            )}

            {form.mode === 'grant' && (
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                    <div>
                        <Label htmlFor="override-auto">Create Cloud immediately (auto)</Label>
                        <p className="text-muted-foreground text-xs">
                            Queues creation requests for the increased limit.
                        </p>
                    </div>
                    <Switch id="override-auto" checked={form.auto} onCheckedChange={auto => patch({ auto })} />
                </div>
            )}

            <div className="space-y-1.5">
                <Label htmlFor="override-reason">Reason (required)</Label>
                <Textarea
                    id="override-reason"
                    value={form.reason}
                    onChange={event => patch({ reason: event.target.value })}
                    placeholder="Explain why you're making this change"
                />
            </div>

            {errors.length > 0 && (
                <ul className="text-destructive space-y-0.5 text-xs">
                    {errors.map(error => (
                        <li key={error}>{error}</li>
                    ))}
                </ul>
            )}

            {failure && !confirming && <p className="text-destructive text-xs">{failure}</p>}

            <Button
                className="w-full"
                disabled={errors.length > 0 || isPending || !userId}
                onClick={() => setConfirming(true)}
            >
                {isPending ? 'Applying…' : `Run ${MODE_LABEL[form.mode]}`}
            </Button>

            <AlertDialog open={confirming} onOpenChange={setConfirming}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{summary.title}</AlertDialogTitle>
                        <AlertDialogDescription asChild>
                            <div className="space-y-2">
                                <ul className="list-disc space-y-1 pl-4 text-sm">
                                    {summary.lines.map(line => (
                                        <li key={line}>{line}</li>
                                    ))}
                                </ul>
                                <div className="flex items-center gap-1.5 pt-1">
                                    <span className="text-xs">Target server</span>
                                    <Badge variant={target.isProd ? 'destructive' : 'outline'}>{target.label}</Badge>
                                    <span className="text-muted-foreground font-mono text-xs">{target.endpoint}</span>
                                </div>
                                {failure && (
                                    <p className="text-destructive pt-1 text-xs">The request failed — {failure}</p>
                                )}
                            </div>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            disabled={isPending}
                            onClick={event => {
                                event.preventDefault();
                                void submit();
                            }}
                        >
                            {isPending ? 'Applying…' : 'Run'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
};
