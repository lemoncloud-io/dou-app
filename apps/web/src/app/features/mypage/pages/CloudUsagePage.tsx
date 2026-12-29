import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { cn } from '@chatic/design-system-primitives';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import {
    Button,
    ChartLegend,
    Divider,
    FilterChip,
    ShareBar,
    StackedBars,
    StatTile,
    Text,
    TextField,
} from '@chatic/design-system-components-mobile';
import { SectionHeader, SegmentedTabs } from '@chatic/design-system-patterns-mobile';
import {
    IconBack,
    IconChevronDown,
    IconChevronRight,
    IconRetry,
    IconSpinner,
} from '@chatic/design-system-assets/icons';

import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { cloudDisplayName } from '../../../utils';
import { useCloudUsage } from '../hooks/useCloudUsage';
import { useOwnedCloud } from '../hooks/useOwnedCloud';
import {
    addDays,
    amountTotal,
    fixMonthRange,
    fixPeriod,
    formatMetricValue,
    formatUsd,
    HISTORY_DAYS,
    lineGroups,
    lineId,
    MAX_PERIOD_DAYS,
    MAX_PERIOD_MONTHS,
    monthCount,
    monthOf,
    monthPeriod,
    monthRangePeriod,
    periodDays,
    priceValue,
    rankAmounts,
    shiftMonthRange,
    shiftPeriod,
    spendGroupOfMetric,
    sumAmounts,
    todayKst,
    usageErrorKind,
    weekPeriod,
    type CloudUsageView,
    type MonthRange,
    type PeriodFix,
    type SpendAmounts,
    type SpendGroup,
    type SpendGroupKey,
    type UsageGrain,
    type UsagePeriod,
    type UsageErrorKind,
    type UsageTrendDay,
} from '../lib/cloudUsage';

const KEY = 'mypage.cloudManage.usage';

const PALETTE = ['bg-point-blue', 'bg-glyph-green', 'bg-point-orange', 'bg-glyph-indigo'];
const NAMED_GROUPS: SpendGroupKey[] = ['logs', 'functions', 'realtime', 'dataStorage'];
const REST_COLOR = 'bg-placeholder';
const STRIPES = 'bg-[repeating-linear-gradient(135deg,transparent_0_3px,hsl(var(--background)/0.6)_3px_6px)]';

type ColorKey = SpendGroupKey | 'rest';

const colorOf = (key: ColorKey): string => (key === 'rest' ? REST_COLOR : PALETTE[NAMED_GROUPS.indexOf(key)]);
const colorKeyOf = (key: SpendGroupKey): ColorKey => (NAMED_GROUPS.includes(key) ? key : 'rest');
const fold = (amounts: SpendAmounts): Array<[ColorKey, number]> => {
    const rest = rankAmounts(amounts)
        .filter(([key]) => !NAMED_GROUPS.includes(key))
        .reduce((sum, [, v]) => sum + v, 0);
    return [...NAMED_GROUPS.map(key => [key, priceValue(amounts[key])] as [ColorKey, number]), ['rest', rest]];
};
const segmentsOf = (amounts: SpendAmounts, estimate: boolean) =>
    fold(amounts).map(([key, value]) => ({ key, value, className: cn(colorOf(key), estimate && STRIPES) }));
const peakOf = (hours: Array<{ hour: string; group$: SpendAmounts }>) =>
    hours.reduce<{ hour: string; total: number; group$: SpendAmounts } | undefined>((best, hour) => {
        const total = amountTotal(hour.group$);
        return !best || total > best.total ? { hour: hour.hour, total, group$: hour.group$ } : best;
    }, undefined);
const spanDates = (from: string, to: string): string[] =>
    Array.from({ length: periodDays({ from, to }) }, (_, i) => addDays(from, i));

const formatters = (locale: string) => {
    const at = (date: string, opts: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
    return {
        usd: (v: number) => formatUsd(v, locale),
        usd3: (v: number) => formatUsd(v, locale, 3),
        day: (date: string) => at(date, { month: 'long', day: 'numeric', weekday: 'short' }),
        plainDay: (date: string) => at(date, { month: 'long', day: 'numeric' }),
        shortDay: (date: string) => at(date, { day: 'numeric', weekday: 'short' }),
        month: (month: string) => at(`${month}-01`, { year: 'numeric', month: 'long' }),
        shortMonth: (month: string) => at(`${month}-01`, { month: 'short' }),
        hour: (hour: string) =>
            new Intl.DateTimeFormat(locale, { hour: 'numeric', timeZone: 'Asia/Seoul' }).format(
                new Date(`${hour}:00:00+09:00`)
            ),
    };
};

const useNameOf = () => {
    const { t } = useTranslation();
    return (key: ColorKey): string => (key === 'rest' ? t(`${KEY}.restGroup`) : t(`${KEY}.group.${key}.name`));
};

const Breakdown = ({ amounts, locale }: { amounts: SpendAmounts; locale: string }) => {
    const nameOf = useNameOf();
    const f = formatters(locale);
    return (
        <div className="flex flex-col gap-1">
            {fold(amounts)
                .filter(([, v]) => v > 0)
                .sort((a, b) => b[1] - a[1])
                .map(([key, value]) => (
                    <div key={key} className="flex items-center justify-between gap-3">
                        <span className="flex items-center gap-1.5">
                            <span aria-hidden className={cn('inline-block size-2.5 rounded-[3px]', colorOf(key))} />
                            <Text variant="caption" className="text-description">
                                {nameOf(key)}
                            </Text>
                        </span>
                        <Text variant="caption" className="tabular-nums text-description">
                            {f.usd3(value)}
                        </Text>
                    </div>
                ))}
        </div>
    );
};

const Notice = ({ text, tone = 'muted' }: { text: string; tone?: 'muted' | 'error' }) => (
    <div className="rounded-xl bg-control-surface px-4 py-4">
        <Text variant="callout" className={tone === 'error' ? 'text-destructive' : 'text-description'}>
            {text}
        </Text>
    </div>
);

const SectionError = ({
    kind,
    onRetry,
    onReset,
}: {
    kind: UsageErrorKind;
    onRetry: () => void;
    onReset: () => void;
}) => {
    const { t } = useTranslation();
    const invalid = kind === 'invalid';
    return (
        <div className="flex flex-col items-start gap-3 rounded-xl bg-control-surface px-4 py-4">
            <Text variant="callout" className="text-destructive">
                {t(invalid ? `${KEY}.invalidRange` : `${KEY}.failed`)}
            </Text>
            <Button variant="outline" onClick={invalid ? onReset : onRetry}>
                {t(invalid ? `${KEY}.resetRange` : `${KEY}.refresh`)}
            </Button>
        </div>
    );
};

const Spinner = () => {
    const { t } = useTranslation();
    return (
        <div role="status" aria-label={t('common.loading')} className="flex justify-center py-10">
            <IconSpinner className="size-6 animate-spin text-muted-foreground" />
        </div>
    );
};

const StepButton = ({
    label,
    disabled,
    onClick,
    next,
}: {
    label: string;
    disabled: boolean;
    onClick: () => void;
    next?: boolean;
}) => (
    <button
        className="shrink-0 p-1.5 text-foreground disabled:text-placeholder"
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
    >
        {next ? <IconChevronRight className="size-5" /> : <IconBack className="size-5" />}
    </button>
);

export const CloudUsagePage = () => {
    const { t, i18n } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { cloudId } = useParams<{ cloudId: string }>();
    const { cloud, isResolved } = useOwnedCloud(cloudId);
    const usageCloudId = cloud?.id;
    const name = cloud ? cloudDisplayName(cloud) : (cloudId ?? '');
    const locale = i18n.language;
    const today = todayKst();
    const earliest = addDays(today, -(HISTORY_DAYS - 1));
    const [hourDate, setHourDate] = useState(today);
    const [grain, setGrain] = useState<UsageGrain>('day');
    const [dayRange, setDayRange] = useState<UsagePeriod>(weekPeriod(today));
    const [monthRange, setMonthRange] = useState<MonthRange>({ from: monthOf(today, -5), to: monthOf(today) });
    const [fix, setFix] = useState<PeriodFix>('none');
    const hourlyRef = useRef<HTMLElement>(null);
    const period: UsagePeriod =
        grain === 'day' ? { ...dayRange, grain: 'day' } : monthRangePeriod(monthRange, today, earliest);
    const hourQuery = useCloudUsage(usageCloudId, { from: hourDate, to: hourDate, grain: 'day' });
    const periodQuery = useCloudUsage(usageCloudId, period);
    const hourError = hourQuery.error ? usageErrorKind(hourQuery.error) : undefined;
    const periodError = periodQuery.error ? usageErrorKind(periodQuery.error) : undefined;
    const errorKind = [hourError, periodError].find(kind => kind === 'gone' || kind === 'notReady');

    // ratchet-allow useEffect -- leave for the cloud list when the cloud is gone, same as CloudHubPage
    useEffect(() => {
        if ((isResolved && !cloud) || errorKind === 'gone') {
            navigate(ROUTES.mypage.cloud.manage, { replace: true });
        }
    }, [isResolved, cloud, errorKind, navigate]);

    const showDay = (date: string) => {
        setHourDate(date);
        hourlyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const openMonth = (month: string) => {
        const range = monthPeriod(month);
        setGrain('day');
        setDayRange({ from: range.from < earliest ? earliest : range.from, to: range.to > today ? today : range.to });
        setFix('none');
    };
    const refetch = () => {
        void hourQuery.refetch();
        void periodQuery.refetch();
    };

    const refresh = (
        <button
            onClick={refetch}
            className="p-2"
            aria-label={t(`${KEY}.refresh`)}
            disabled={hourQuery.isFetching || periodQuery.isFetching}
        >
            <IconRetry
                className={
                    hourQuery.isFetching || periodQuery.isFetching
                        ? 'size-5 animate-spin text-placeholder'
                        : 'size-5 text-foreground'
                }
            />
        </button>
    );

    if (!usageCloudId) {
        return (
            <div className="flex min-h-0 flex-1 flex-col bg-background">
                <PageHeader title={t(`${KEY}.title`)} />
                <Spinner />
            </div>
        );
    }

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t(`${KEY}.title`)} rightAction={refresh} />
            </div>
            <div className="flex flex-col gap-4 pb-8 pt-4">
                <Text variant="heading" className="truncate px-4">
                    {name}
                </Text>
                {errorKind === 'notReady' ? (
                    <div className="flex flex-col items-center gap-4 px-4 pt-10 text-center">
                        <Text variant="callout" className="text-description">
                            {t(`${KEY}.notReady`)}
                        </Text>
                    </div>
                ) : (
                    <>
                        <section ref={hourlyRef} className="scroll-mt-14">
                            <HourlySection
                                key={hourDate}
                                usage={hourQuery.data}
                                pending={hourQuery.isPending}
                                error={hourError}
                                onRetry={() => void hourQuery.refetch()}
                                date={hourDate}
                                today={today}
                                earliest={earliest}
                                locale={locale}
                                onDate={setHourDate}
                            />
                        </section>
                        <Divider variant="block" />
                        <PeriodSection
                            usage={periodQuery.data}
                            pending={periodQuery.isPending}
                            error={periodError}
                            onRetry={() => void periodQuery.refetch()}
                            onReset={() => {
                                setGrain('day');
                                setDayRange(weekPeriod(today));
                                setFix('none');
                            }}
                            grain={grain}
                            dayRange={dayRange}
                            monthRange={monthRange}
                            fix={fix}
                            today={today}
                            earliest={earliest}
                            selectedDay={hourDate}
                            locale={locale}
                            onGrain={next => {
                                setGrain(next);
                                setFix('none');
                            }}
                            onDayRange={(range, nextFix) => {
                                setDayRange(range);
                                setFix(nextFix);
                            }}
                            onMonthRange={(range, nextFix) => {
                                setMonthRange(range);
                                setFix(nextFix);
                            }}
                            onDay={showDay}
                            onMonth={openMonth}
                        />
                        <Divider variant="block" />
                        <WhereSection
                            periodUsage={periodQuery.data}
                            dayUsage={hourQuery.data}
                            hourDate={hourDate}
                            failed={!!hourError || !!periodError}
                            locale={locale}
                        />
                        <Divider variant="block" />
                        <TodaySection usage={hourQuery.data} failed={!!hourError} locale={locale} />
                        <Text variant="caption" className="px-4 text-placeholder">
                            {t(`${KEY}.scopeNote`)}
                        </Text>
                    </>
                )}
            </div>
            <SafeAreaBottomSpacer />
        </div>
    );
};

interface HourlySectionProps {
    usage?: CloudUsageView;
    pending: boolean;
    error?: UsageErrorKind;
    onRetry: () => void;
    date: string;
    today: string;
    earliest: string;
    locale: string;
    onDate: (date: string) => void;
}

const HourlySection = ({
    usage,
    pending,
    error,
    onRetry,
    date,
    today,
    earliest,
    locale,
    onDate,
}: HourlySectionProps) => {
    const { t } = useTranslation();
    const nameOf = useNameOf();
    const f = formatters(locale);
    const [selectedHour, setSelectedHour] = useState<string | undefined>(undefined);
    const day: UsageTrendDay | undefined = usage?.trend$?.day$$.find(d => d.date === date);
    const hours = day?.hour$$ ?? [];
    const peak = peakOf(hours);
    const peakTop = peak ? rankAmounts(peak.group$)[0] : undefined;
    const hour = hours.find(h => h.hour === (selectedHour ?? peak?.hour));
    const calib = usage?.trend$?.calib$;
    const legend = [
        ...([...NAMED_GROUPS, 'rest'] as ColorKey[]).map(key => ({ key, label: nameOf(key), className: colorOf(key) })),
        { key: 'aws', label: t(`${KEY}.legend.aws`), className: 'bg-description' },
        { key: 'usage', label: t(`${KEY}.legend.usage`), className: cn('bg-description', STRIPES) },
    ];
    const isToday = date === today;

    return (
        <div className="flex flex-col gap-1">
            <SectionHeader title={t(`${KEY}.hourlyTitle`)} />
            <div className="flex items-end gap-1 px-4">
                <StepButton
                    label={t(`${KEY}.dayPrev`)}
                    disabled={date <= earliest}
                    onClick={() => onDate(addDays(date, -1))}
                />
                <div className="min-w-0 flex-1">
                    <TextField
                        type="date"
                        aria-label={t(`${KEY}.hourDate`)}
                        value={date}
                        min={earliest}
                        max={today}
                        onChange={value => value && onDate(value > today ? today : value < earliest ? earliest : value)}
                        className="px-0"
                    />
                </div>
                <StepButton
                    label={t(`${KEY}.dayNext`)}
                    disabled={date >= today}
                    onClick={() => onDate(addDays(date, 1))}
                    next
                />
                <FilterChip
                    label={t(`${KEY}.todayChip`)}
                    selected={isToday}
                    onClick={() => onDate(today)}
                    className="mb-2.5 py-1 text-[12px]"
                />
            </div>
            <div className="mt-3 flex flex-col gap-3 px-4">
                {error ? (
                    <SectionError kind={error} onRetry={onRetry} onReset={() => onDate(today)} />
                ) : pending ? (
                    <Spinner />
                ) : !day ? (
                    <Notice text={t(`${KEY}.dayEmpty`)} />
                ) : (
                    <>
                        <div className="flex flex-col gap-0.5">
                            <Text variant="caption" className="text-description">
                                {isToday ? t(`${KEY}.todaySoFar`) : t(`${KEY}.daySpent`, { date: f.day(date) })}
                            </Text>
                            <div className="flex items-baseline gap-2">
                                <Text variant="title" className="tabular-nums">
                                    {f.usd(amountTotal(day.group$))}
                                </Text>
                                <Text variant="caption" className="text-description">
                                    {day.source === 'usage'
                                        ? t(`${KEY}.legend.usage`)
                                        : day.estimated
                                          ? t(`${KEY}.dayAwsPending`)
                                          : t(`${KEY}.legend.aws`)}
                                </Text>
                            </div>
                            {peak && peakTop && (
                                <Text variant="callout" className="text-foreground">
                                    {t(`${KEY}.peakHour`, {
                                        when: f.hour(peak.hour),
                                        amount: f.usd3(peak.total),
                                        name: t(`${KEY}.group.${peakTop[0]}.name`),
                                        part: f.usd3(peakTop[1]),
                                    })}
                                </Text>
                            )}
                        </div>
                        {!hours.length ? (
                            <div className="flex flex-col gap-1 rounded-xl bg-control-surface px-4 py-4">
                                <Text variant="callout" className="text-description">
                                    {t(`${KEY}.noHourly`)}
                                </Text>
                                <Text variant="caption" className="text-placeholder">
                                    {t(`${KEY}.noHourlyHint`, {
                                        date: usage?.trend$ ? f.plainDay(usage.trend$.hourlyFrom) : '',
                                    })}
                                </Text>
                                <Breakdown amounts={day.group$} locale={locale} />
                            </div>
                        ) : (
                            <>
                                <StackedBars
                                    label={t(`${KEY}.hourlyTitle`)}
                                    maxLabel={t(`${KEY}.perHourMax`, { amount: f.usd3(peak?.total ?? 0) })}
                                    barLabels={Array.from({ length: 24 }, (_, h) =>
                                        h % 6 === 0 ? t(`${KEY}.hourAxis`, { hour: h }) : ''
                                    )}
                                    selectedKey={hour?.hour}
                                    onSelect={setSelectedHour}
                                    bars={Array.from({ length: 24 }, (_, h) => {
                                        const key = `${date}T${String(h).padStart(2, '0')}`;
                                        const found = hours.find(x => x.hour === key);
                                        return {
                                            key,
                                            label: found
                                                ? `${f.hour(key)} ${f.usd3(amountTotal(found.group$))}`
                                                : f.hour(key),
                                            segments: found ? segmentsOf(found.group$, day.source === 'usage') : [],
                                        };
                                    })}
                                />
                                {hour && (
                                    <div className="flex flex-col gap-1.5 rounded-xl bg-control-surface px-3 py-2.5">
                                        <div className="flex justify-between">
                                            <Text variant="label">
                                                {t(`${KEY}.hourRange`, { hour: f.hour(hour.hour) })}
                                            </Text>
                                            <Text variant="label" className="tabular-nums">
                                                {f.usd3(amountTotal(hour.group$))}
                                            </Text>
                                        </div>
                                        <Breakdown amounts={hour.group$} locale={locale} />
                                    </div>
                                )}
                                <Text variant="caption" className="text-placeholder">
                                    {t(day.source === 'usage' ? `${KEY}.hourSplitUsage` : `${KEY}.hourSplitAws`)}
                                </Text>
                                {day.source === 'usage' && calib && (
                                    <Text
                                        variant="caption"
                                        className={calib.status === 'ok' ? 'text-placeholder' : 'text-point-orange'}
                                    >
                                        {calib.status === 'ok'
                                            ? t(`${KEY}.calib.ok`, { date: calib.date ? f.day(calib.date) : '' })
                                            : calib.status === 'capped'
                                              ? t(`${KEY}.calib.capped`, { factor: calib.factor })
                                              : t(`${KEY}.calib.none`)}
                                    </Text>
                                )}
                            </>
                        )}
                        <ChartLegend items={legend} />
                        <div className="rounded-xl bg-point-blue/10 px-3 py-2.5">
                            <Text variant="caption" className="block text-point-blue">
                                {t(`${KEY}.estimateNote`)}
                            </Text>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

interface PeriodSectionProps {
    usage?: CloudUsageView;
    pending: boolean;
    error?: UsageErrorKind;
    onRetry: () => void;
    onReset: () => void;
    grain: UsageGrain;
    dayRange: UsagePeriod;
    monthRange: MonthRange;
    fix: PeriodFix;
    today: string;
    earliest: string;
    selectedDay: string;
    locale: string;
    onGrain: (grain: UsageGrain) => void;
    onDayRange: (range: UsagePeriod, fix: PeriodFix) => void;
    onMonthRange: (range: MonthRange, fix: PeriodFix) => void;
    onDay: (date: string) => void;
    onMonth: (month: string) => void;
}

const PeriodSection = (props: PeriodSectionProps) => {
    const { usage, pending, grain, dayRange, monthRange, fix, today, earliest, selectedDay, locale } = props;
    const { t } = useTranslation();
    const f = formatters(locale);
    const currentMonth = monthOf(today);
    const earliestMonth = earliest.slice(0, 7);
    const trend = usage?.trend$;
    const units: Array<{ key: string; group$: SpendAmounts; estimate: boolean }> =
        grain === 'month'
            ? (trend?.month$$ ?? []).map(m => ({
                  key: m.month,
                  group$: m.group$,
                  estimate: m.source === 'mixed',
              }))
            : (trend?.day$$ ?? []).map(d => ({
                  key: d.date,
                  group$: d.group$,
                  estimate: d.source === 'usage',
              }));
    const total = amountTotal(sumAmounts(units.map(u => u.group$)));
    const estimateTotal = amountTotal(sumAmounts(units.filter(u => u.estimate).map(u => u.group$)));
    const groups = lineGroups(
        grain === 'month' ? (trend?.month$$ ?? []).flatMap(m => m.line$$) : (trend?.day$$ ?? []).flatMap(d => d.line$$)
    );
    const groupTotal = groups.reduce((sum, g) => sum + g.price, 0);
    const biggest = groups[0];
    const maxUnit = Math.max(...units.map(u => amountTotal(u.group$)), 0);

    const dayQuick = (pick: 'week' | 'thisMonth'): UsagePeriod =>
        pick === 'week' ? weekPeriod(today) : { from: `${currentMonth}-01`, to: today };
    const monthQuick = (count: number): MonthRange => ({ from: monthOf(today, -(count - 1)), to: currentMonth });
    const sameDay = (a: UsagePeriod) => a.from === dayRange.from && a.to === dayRange.to;
    const sameMonth = (a: MonthRange) => a.from === monthRange.from && a.to === monthRange.to;
    const changeDay = (end: 'from' | 'to') => (value: string) => {
        if (!value) return;
        const next = fixPeriod({ ...dayRange, [end]: value < earliest ? earliest : value }, end, today);
        props.onDayRange(next.period, next.fix);
    };
    const changeMonth = (end: 'from' | 'to') => (value: string) => {
        if (!value) return;
        const next = fixMonthRange(
            { ...monthRange, [end]: value < earliestMonth ? earliestMonth : value },
            end,
            currentMonth
        );
        props.onMonthRange(next.range, next.fix);
    };
    const dates = grain === 'day' ? spanDates(dayRange.from, dayRange.to) : [];
    const months =
        grain === 'month'
            ? Array.from({ length: monthCount(monthRange) }, (_, i) => monthOf(`${monthRange.from}-01`, i))
            : [];

    return (
        <section className="flex flex-col gap-1">
            <SectionHeader title={t(`${KEY}.periodTitle`)} />
            <div className="flex flex-col gap-2 px-4">
                <SegmentedTabs
                    items={[
                        { id: 'day', label: t(`${KEY}.grain.day`) },
                        { id: 'month', label: t(`${KEY}.grain.month`) },
                    ]}
                    value={grain}
                    onChange={id => props.onGrain(id as UsageGrain)}
                />
                <div className="mt-1 flex justify-end gap-1.5">
                    {grain === 'day' ? (
                        <>
                            <FilterChip
                                label={t(`${KEY}.quick.week`)}
                                selected={sameDay(dayQuick('week'))}
                                onClick={() => props.onDayRange(dayQuick('week'), 'none')}
                                className="py-1 text-[12px]"
                            />
                            <FilterChip
                                label={t(`${KEY}.quick.thisMonth`)}
                                selected={sameDay(dayQuick('thisMonth'))}
                                onClick={() => props.onDayRange(dayQuick('thisMonth'), 'none')}
                                className="py-1 text-[12px]"
                            />
                        </>
                    ) : (
                        [6, 12].map(count => (
                            <FilterChip
                                key={count}
                                label={t(`${KEY}.quick.months`, { count })}
                                selected={sameMonth(monthQuick(count))}
                                onClick={() => props.onMonthRange(monthQuick(count), 'none')}
                                className="py-1 text-[12px]"
                            />
                        ))
                    )}
                </div>
                <div className="flex gap-2">
                    <div className="min-w-0 flex-1">
                        <TextField
                            type={grain === 'day' ? 'date' : 'month'}
                            label={t(`${KEY}.periodFrom`)}
                            value={grain === 'day' ? dayRange.from : monthRange.from}
                            min={grain === 'day' ? earliest : earliestMonth}
                            max={grain === 'day' ? today : currentMonth}
                            onChange={grain === 'day' ? changeDay('from') : changeMonth('from')}
                            className="px-0"
                        />
                    </div>
                    <div className="min-w-0 flex-1">
                        <TextField
                            type={grain === 'day' ? 'date' : 'month'}
                            label={t(`${KEY}.periodTo`)}
                            value={grain === 'day' ? dayRange.to : monthRange.to}
                            min={grain === 'day' ? earliest : earliestMonth}
                            max={grain === 'day' ? today : currentMonth}
                            onChange={grain === 'day' ? changeDay('to') : changeMonth('to')}
                            className="px-0"
                        />
                    </div>
                </div>
                <div className="flex items-center justify-between">
                    <StepButton
                        label={t(`${KEY}.periodPrev`)}
                        disabled={grain === 'day' ? dayRange.from <= earliest : monthRange.from <= earliestMonth}
                        onClick={() =>
                            grain === 'day'
                                ? props.onDayRange(shiftPeriod(dayRange, -1, today, earliest), 'none')
                                : props.onMonthRange(
                                      shiftMonthRange(monthRange, -1, currentMonth, earliestMonth),
                                      'none'
                                  )
                        }
                    />
                    <Text variant="callout" className="text-description">
                        {grain === 'day'
                            ? t(`${KEY}.periodRange`, {
                                  from: f.plainDay(dayRange.from),
                                  to: f.plainDay(dayRange.to),
                                  days: periodDays(dayRange),
                              })
                            : t(`${KEY}.monthRange`, {
                                  from: f.month(monthRange.from),
                                  to: f.month(monthRange.to),
                                  count: monthCount(monthRange),
                              })}
                    </Text>
                    <StepButton
                        label={t(`${KEY}.periodNext`)}
                        disabled={grain === 'day' ? dayRange.to >= today : monthRange.to >= currentMonth}
                        onClick={() =>
                            grain === 'day'
                                ? props.onDayRange(shiftPeriod(dayRange, 1, today), 'none')
                                : props.onMonthRange(shiftMonthRange(monthRange, 1, currentMonth), 'none')
                        }
                        next
                    />
                </div>
                {fix !== 'none' && (
                    <Text variant="caption" className="text-point-orange">
                        {fix === 'trimmed'
                            ? t(grain === 'day' ? `${KEY}.periodFix.trimmed` : `${KEY}.periodFix.trimmedMonth`, {
                                  days: MAX_PERIOD_DAYS,
                                  months: MAX_PERIOD_MONTHS,
                              })
                            : t(`${KEY}.periodFix.${fix}`)}
                    </Text>
                )}
            </div>
            <div className="mt-3 flex flex-col gap-3 px-4">
                {props.error ? (
                    <SectionError kind={props.error} onRetry={props.onRetry} onReset={props.onReset} />
                ) : pending ? (
                    <Spinner />
                ) : !units.length ? (
                    <Notice
                        text={t(usage?.cost$.status === 'unavailable' ? `${KEY}.unavailable` : `${KEY}.periodEmpty`)}
                        tone={usage?.cost$.status === 'unavailable' ? 'error' : 'muted'}
                    />
                ) : (
                    <>
                        <div className="flex flex-col gap-1 rounded-2xl bg-control-surface px-4 py-4">
                            <Text variant="caption" className="text-description">
                                {t(`${KEY}.periodSpent`)}
                            </Text>
                            <Text variant="title" className="tabular-nums">
                                {f.usd(total)}
                            </Text>
                            {estimateTotal > 0 && (
                                <Text variant="caption" className="text-description">
                                    {estimateTotal < total
                                        ? t(`${KEY}.totalSplit`, {
                                              aws: f.usd(total - estimateTotal),
                                              usage: f.usd(estimateTotal),
                                          })
                                        : t(`${KEY}.totalUsageOnly`)}
                                </Text>
                            )}
                            {biggest && (
                                <Text variant="callout" className="mt-1 text-foreground">
                                    {t(`${KEY}.topSpend`, {
                                        name: t(`${KEY}.group.${biggest.key}.name`),
                                        amount: f.usd(biggest.price),
                                        share: `${groupTotal > 0 ? Math.round((biggest.price / groupTotal) * 100) : 0}%`,
                                    })}
                                </Text>
                            )}
                            {trend?.forecastPrice$ && grain === 'day' && (
                                <StatTile
                                    className="mt-2 bg-background"
                                    label={t(`${KEY}.forecast`)}
                                    value={f.usd(priceValue(trend.forecastPrice$))}
                                    note={t(`${KEY}.forecastHint`)}
                                />
                            )}
                        </div>
                        <Text variant="caption" className="text-placeholder">
                            {t(grain === 'day' ? `${KEY}.dayBarHint` : `${KEY}.monthBarHint`)}
                        </Text>
                        {grain === 'day' ? (
                            <StackedBars
                                label={t(`${KEY}.periodTitle`)}
                                maxLabel={t(`${KEY}.perDayMax`, { amount: f.usd(maxUnit) })}
                                barLabels={dates.length <= 7 ? dates.map(f.shortDay) : undefined}
                                axis={
                                    dates.length > 7
                                        ? [
                                              f.plainDay(dates[0]),
                                              f.plainDay(dates[Math.floor(dates.length / 2)]),
                                              f.plainDay(dates[dates.length - 1]),
                                          ]
                                        : undefined
                                }
                                selectedKey={selectedDay}
                                onSelect={props.onDay}
                                bars={dates.map(date => {
                                    const u = units.find(x => x.key === date);
                                    return {
                                        key: date,
                                        label: u ? `${f.day(date)} ${f.usd(amountTotal(u.group$))}` : f.day(date),
                                        segments: u ? segmentsOf(u.group$, u.estimate) : [],
                                    };
                                })}
                            />
                        ) : (
                            <StackedBars
                                label={t(`${KEY}.periodTitle`)}
                                maxLabel={t(`${KEY}.perMonthMax`, { amount: f.usd(maxUnit) })}
                                barLabels={months.map(f.shortMonth)}
                                onSelect={props.onMonth}
                                bars={months.map(month => {
                                    const u = units.find(x => x.key === month);
                                    return {
                                        key: month,
                                        label: u ? `${f.month(month)} ${f.usd(amountTotal(u.group$))}` : f.month(month),
                                        segments: u ? segmentsOf(u.group$, u.estimate) : [],
                                    };
                                })}
                            />
                        )}
                    </>
                )}
            </div>
        </section>
    );
};

interface WhereSectionProps {
    periodUsage?: CloudUsageView;
    dayUsage?: CloudUsageView;
    hourDate: string;
    failed: boolean;
    locale: string;
}

const WhereSection = ({ periodUsage, dayUsage, hourDate, failed, locale }: WhereSectionProps) => {
    const { t } = useTranslation();
    const f = formatters(locale);
    const [scope, setScope] = useState<'period' | 'day'>('period');
    const trend = periodUsage?.trend$;
    const periodLines =
        trend?.grain === 'month'
            ? (trend.month$$ ?? []).flatMap(m => m.line$$)
            : (trend?.day$$ ?? []).flatMap(d => d.line$$);
    const dayLines = (dayUsage?.trend$?.day$$ ?? []).filter(d => d.date === hourDate).flatMap(d => d.line$$);
    const groups = lineGroups(scope === 'period' ? periodLines : dayLines);
    const total = groups.reduce((sum, g) => sum + g.price, 0);
    const pct = (v: number) => `${total > 0 ? Math.round((v / total) * 100) : 0}%`;
    return (
        <section className="flex flex-col gap-1">
            <SectionHeader title={t(`${KEY}.whereTitle`)} />
            <div className="px-4 pb-1">
                <SegmentedTabs
                    items={[
                        { id: 'period', label: t(`${KEY}.scopePeriod`) },
                        { id: 'day', label: f.shortDay(hourDate) },
                    ]}
                    value={scope}
                    onChange={id => setScope(id as 'period' | 'day')}
                />
            </div>
            <div className="flex flex-col px-4">
                {groups.length ? (
                    groups.map(group => (
                        <GroupRow
                            key={group.key}
                            group={group}
                            total={total}
                            usd={f.usd}
                            pct={pct}
                            color={colorOf(colorKeyOf(group.key))}
                        />
                    ))
                ) : (
                    <Notice
                        text={t(failed ? `${KEY}.failed` : `${KEY}.periodEmpty`)}
                        tone={failed ? 'error' : 'muted'}
                    />
                )}
            </div>
        </section>
    );
};

const TodaySection = ({ usage, failed, locale }: { usage?: CloudUsageView; failed: boolean; locale: string }) => {
    const { t } = useTranslation();
    const metric = usage?.metric$;
    const time = metric?.fetchedAt
        ? new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(metric.fetchedAt)
        : '';
    return (
        <section className="flex flex-col gap-1">
            <SectionHeader title={t(`${KEY}.todayTitle`)} />
            <Text variant="caption" className="px-4 text-placeholder">
                {t(`${KEY}.todayHint`)}
            </Text>
            <div className="mt-2 flex flex-col gap-2 px-4">
                {failed ? (
                    <Notice text={t(`${KEY}.failed`)} tone="error" />
                ) : !metric ? (
                    <Spinner />
                ) : metric.status === 'unavailable' ? (
                    <Notice text={t(`${KEY}.metricUnavailable`)} />
                ) : (
                    <>
                        <div className="grid grid-cols-2 gap-2">
                            {metric.item$$.map(item => (
                                <StatTile
                                    key={item.key}
                                    label={t(`${KEY}.metric.${item.key}.label`, { defaultValue: item.key })}
                                    value={t(`${KEY}.metric.${item.key}.value`, {
                                        value: formatMetricValue(item, locale),
                                        defaultValue: formatMetricValue(item, locale),
                                    })}
                                    note={t(`${KEY}.countsToward`, {
                                        name: t(`${KEY}.group.${spendGroupOfMetric(item.key)}.name`),
                                    })}
                                />
                            ))}
                        </div>
                        <Text
                            variant="caption"
                            className={metric.status === 'limited' ? 'text-point-orange' : 'text-placeholder'}
                        >
                            {t(metric.status === 'limited' ? `${KEY}.metricLimited` : `${KEY}.asOfMetric`, { time })}
                        </Text>
                    </>
                )}
            </div>
        </section>
    );
};

interface GroupRowProps {
    group: SpendGroup;
    color: string;
    total: number;
    usd: (v: number) => string;
    pct: (v: number) => string;
}

const GroupRow = ({ group, total, usd, pct, color }: GroupRowProps) => {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const name = t(`${KEY}.group.${group.key}.name`);
    const lines = group.lines.filter(line => priceValue(line.price$) >= 0.005);

    return (
        <div className="flex flex-col gap-2 border-b border-control-idle py-3 last:border-b-0">
            <button
                className="flex items-center justify-between gap-3 text-left"
                onClick={() => setOpen(!open)}
                disabled={!lines.length}
                aria-expanded={open}
            >
                <span className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-1.5">
                        <span aria-hidden className={cn('inline-block size-2.5 shrink-0 rounded-[3px]', color)} />
                        <Text variant="callout">{name}</Text>
                    </span>
                    <Text variant="caption" className="text-placeholder">
                        {t(`${KEY}.group.${group.key}.hint`)}
                    </Text>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                    <span className="flex flex-col items-end">
                        <Text variant="callout" className="tabular-nums">
                            {usd(group.price)}
                        </Text>
                        <Text variant="caption" className="text-placeholder">
                            {pct(group.price)}
                        </Text>
                    </span>
                    {lines.length > 0 &&
                        (open ? (
                            <IconChevronDown className="size-4 text-placeholder" />
                        ) : (
                            <IconChevronRight className="size-4 text-placeholder" />
                        ))}
                </span>
            </button>
            <ShareBar value={group.price} max={total} label={name} />
            {open && (
                <div className="flex flex-col gap-2 rounded-lg bg-control-surface px-3 py-2.5">
                    {lines.map(line => (
                        <div key={lineId(line)} className="flex flex-col">
                            <div className="flex items-center justify-between gap-3">
                                <Text variant="caption" className="text-foreground">
                                    {t(`${KEY}.line.${line.key}`, { defaultValue: line.key })}
                                </Text>
                                <Text variant="caption" className="tabular-nums text-foreground">
                                    {usd(priceValue(line.price$))}
                                </Text>
                            </div>
                            {line.mixed && (
                                <Text variant="caption" className="text-description">
                                    {t(`${KEY}.mixed`, {
                                        services: line.services
                                            .map(s => t(`${KEY}.service.${s}`, { defaultValue: s }))
                                            .join(' · '),
                                    })}
                                </Text>
                            )}
                            <span className="text-[11px] leading-4 text-placeholder">{line.useType}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};
