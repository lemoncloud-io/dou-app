import { useEffect, useState } from 'react';

import { useDebounce } from '@chatic/runtime-react/react-utils';

import type { FilterValues } from '../lib/filters';

interface MembershipFilterRailProps {
    values: FilterValues;
    onChange: (patch: Record<string, string>) => void;
    pageSize: number;
}

const STATUSES = ['', 'active', 'canceled', 'expired', 'none'];
const PLATFORMS = ['', 'apple-inapp', 'google-inapp'];

const selectClass =
    'h-8 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground outline-none focus:border-ring';
const inputClass = `${selectClass} placeholder:text-muted-foreground/60`;
const labelClass = 'text-[10px] uppercase tracking-wider text-muted-foreground';

export const MembershipFilterRail = ({ values, onChange, pageSize }: MembershipFilterRailProps) => {
    const [userIdDraft, setUserIdDraft] = useState(values.userId ?? '');
    const [productDraft, setProductDraft] = useState(values.productId ?? '');
    const settledUserId = useDebounce(userIdDraft, 300);
    const settledProduct = useDebounce(productDraft, 300);

    useEffect(() => {
        if (settledUserId.trim() !== (values.userId ?? '')) onChange({ userId: settledUserId.trim() });
    }, [settledUserId]);

    useEffect(() => {
        if (settledProduct.trim() !== (values.productId ?? '')) onChange({ productId: settledProduct.trim() });
    }, [settledProduct]);

    useEffect(() => setUserIdDraft(values.userId ?? ''), [values.userId]);
    useEffect(() => setProductDraft(values.productId ?? ''), [values.productId]);

    return (
        <aside className="flex w-64 shrink-0 flex-col gap-5 overflow-y-auto border-r border-border bg-card px-4 py-4">
            <section className="flex flex-col gap-3">
                <header>
                    <h2 className="text-xs font-semibold text-foreground">Filters</h2>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                        Applies within the loaded <span className="tabular-nums">{pageSize}</span> rows. The server
                        still ignores these axes.
                    </p>
                </header>

                <label className="flex flex-col gap-1">
                    <span className={labelClass}>Status</span>
                    <select
                        className={selectClass}
                        value={values.status ?? ''}
                        onChange={event => onChange({ status: event.target.value })}
                    >
                        {STATUSES.map(value => (
                            <option key={value || 'all'} value={value}>
                                {value || 'All'}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="flex flex-col gap-1">
                    <span className={labelClass}>Platform</span>
                    <select
                        className={selectClass}
                        value={values.platform ?? ''}
                        onChange={event => onChange({ platform: event.target.value })}
                    >
                        {PLATFORMS.map(value => (
                            <option key={value || 'all'} value={value}>
                                {value || 'All'}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="flex flex-col gap-1">
                    <span className={labelClass}>userId</span>
                    <input
                        className={inputClass}
                        placeholder="Partial match"
                        value={userIdDraft}
                        onChange={event => setUserIdDraft(event.target.value)}
                    />
                </label>

                <label className="flex flex-col gap-1">
                    <span className={labelClass}>Product</span>
                    <input
                        className={inputClass}
                        placeholder="pro_tier_01"
                        value={productDraft}
                        onChange={event => setProductDraft(event.target.value)}
                    />
                </label>
            </section>

            <section className="flex flex-col gap-2 border-t border-border pt-4">
                <header>
                    <h2 className="text-xs font-semibold text-foreground">Migration check</h2>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                        `isSuper` is a retired axis. This is for finding the records still carrying it.
                    </p>
                </header>
                <button
                    type="button"
                    onClick={() => onChange({ isSuper: values.isSuper ? '' : '1' })}
                    className={`h-8 rounded-md border px-2 text-xs transition-colors ${
                        values.isSuper
                            ? 'border-ring bg-accent text-foreground'
                            : 'border-input bg-background text-muted-foreground hover:text-foreground'
                    }`}
                >
                    isSuper=1 only
                </button>
            </section>
        </aside>
    );
};
