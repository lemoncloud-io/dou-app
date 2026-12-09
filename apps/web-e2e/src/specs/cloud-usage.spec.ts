import { CLOUD, ownCloud } from '../fixtures/cloud';
import { dmRoom, roomsSocket } from '../fixtures/rooms';
import { expect, test } from '../support/test';

const kstToday = (): string => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const usd = (double: number) => ({ currency: 'USD', millis: Math.round(double * 1000), double });

const usageView = (from: string, to: string) => {
    const today = kstToday();
    return {
        cloudId: CLOUD.id,
        workspaceId: 'e2e-workspace',
        month: today.slice(0, 7),
        estimated: 1,
        priceBasis: 'aws-unblended',
        scope: 'account',
        cost$: { status: 'ok', from, to, days: 1, currency: 'USD', bucket$$: [], day$$: [] },
        metric$: {
            status: 'ok',
            date: today,
            period: 3600,
            item$$: [{ key: 'sqs.requests', bucket: 'other', service: 'sqs', unit: 'Count', value: 22_000 }],
        },
        trend$: {
            grain: 'day',
            from,
            to,
            hourlyFrom: from,
            day$$: [
                {
                    date: today,
                    source: 'usage',
                    group$: { messaging: usd(0.011), logs: usd(0.006) },
                    hour$$: [{ hour: `${today}T09`, group$: { messaging: usd(0.004) } }],
                    line$$: [],
                },
            ],
        },
    };
};

test('a cloud owner opens the usage screen from the cloud hub and sees spend by hour, by period and today', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    ownCloud(backend);
    const asked: Record<string, string>[] = [];
    backend.useHttp({
        [`GET /clouds/${CLOUD.id}/usage`]: request => {
            const query = Object.fromEntries(new URL(request.url()).searchParams);
            asked.push(query);
            return usageView(query.from, query.to);
        },
    });

    await page.goto('/');
    shell.push('OnNavigate', { path: `/mypage/cloud-manage/${CLOUD.id}`, replace: false });
    await page.getByText('Usage', { exact: true }).click();

    await expect(page.getByText('Spend by hour')).toBeVisible();
    await expect(page.getByText('Spent today so far')).toBeVisible();
    await expect(page.getByText('Spent in the chosen period')).toBeVisible();
    await expect(page.getByText('How much was used today')).toBeVisible();
    await evidence.shot('usage screen for an owned cloud');

    const today = kstToday();
    await expect.poll(() => asked.length).toBeGreaterThanOrEqual(2);
    expect(asked).toEqual(
        expect.arrayContaining([expect.objectContaining({ from: today, to: today, grain: 'day', hours: '1' })])
    );
});
