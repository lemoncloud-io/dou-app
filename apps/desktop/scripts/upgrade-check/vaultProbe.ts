import { app, safeStorage } from 'electron';

import { safeStorageVault } from '@chatic/storage-safe-storage';

const userData = process.env.PROBE_USERDATA ?? '';
app.setName(process.env.PROBE_APP_NAME ?? 'DoU Dev');
app.setPath('userData', userData);

const parse = (value: string | undefined): Record<string, unknown> | null => {
    if (!value) return null;
    try {
        const parsed: unknown = JSON.parse(value);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
        return null;
    }
};

void app.whenReady().then(async () => {
    const snapshot = await safeStorageVault({ safeStorage, directory: userData, platform: process.platform }).get();
    const relay = parse(snapshot.values['chatic-relay-token']);
    const clouds = parse(snapshot.values['chatic-cloud-token-cache']);
    const report = {
        status: snapshot.status,
        keys: Object.keys(snapshot.values).sort(),
        userId: typeof relay?.['id'] === 'string' ? relay['id'] : null,
        accountId: typeof relay?.['accountId'] === 'string' ? relay['accountId'] : null,
        clouds: clouds ? Object.keys(clouds).sort() : [],
    };
    process.stdout.write(`PROBE ${JSON.stringify(report)}\n`);
    app.quit();
});
