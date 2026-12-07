import { readSession, sessionCommands, waitForCloudSocket } from '@chatic/runtime/api';
import { getRepositories } from '@chatic/runtime/engine';

import type { CommandContext } from '../cli';
import { defaultConnectEnv, findRegistrations } from '../connect/claude';
import { roomCount, scopedSettings } from '@chatic/agent-tools';

import { readRawSettings, sessionPlace } from '../settings/settingsFile';
import { CLOUD_SOCKET_TIMEOUT_MS, enterSite, listSites } from '../sites';
import { clearAskFiles } from '../ask';

export const statusCommand = async ({ io, profile, stage, status, connectEnv }: CommandContext): Promise<number> => {
    const { auth, context } = readSession();
    const settings = scopedSettings(readRawSettings(profile), sessionPlace());
    const writes =
        settings.tier === 'write' || settings.tier === 'full'
            ? roomCount(settings.writeRooms ?? settings.allowRooms)
            : 0;
    const claude = findRegistrations(connectEnv ?? defaultConnectEnv()).filter(
        registration => registration.profile === profile
    );
    const service = (await status?.service()) ?? null;
    const report = {
        stage,
        profile,
        signedIn: auth.isAuthenticated,
        userId: context.identity.userId ?? null,
        place: sessionPlace(),
        server: context.activeServer.kind,
        service,
        agent: { tier: settings.tier, readRooms: roomCount(settings.allowRooms), writeRooms: writes },
        claude: claude.map(registration => `${registration.where}:${registration.name}`),
    };
    if (status?.json) {
        io.out(JSON.stringify(report));
        return 0;
    }
    io.out(`DoU ${stage === 'prod' ? 'prod' : 'dev'} · ${profile}`);
    io.out(report.signedIn ? `Signed in as ${report.userId ?? '(unknown)'}` : 'Not signed in. Run dou login.');
    io.out(`Place: ${report.place.cloudId ?? 'relay'}${report.place.siteId ? ` / ${report.place.siteId}` : ''}`);
    io.out(`Background: ${service === null ? 'unknown' : service ? 'running' : 'stopped'}`);
    io.out(`Agent: tier ${settings.tier}, read ${roomCount(settings.allowRooms)} rooms, write ${writes} rooms`);
    io.out(`Claude: ${report.claude.length > 0 ? report.claude.join(', ') : 'not connected. Run dou connect claude.'}`);
    return 0;
};

interface CloudRow {
    cloudId: string;
    name: string | null;
}

const cloudRows = async (): Promise<CloudRow[]> => {
    const { pairing } = readSession();
    const rows = new Map<string, string | null>();
    pairing.cloudIds.forEach(cloudId => rows.set(cloudId, pairing.cloudNames[cloudId] ?? null));
    try {
        const { list } = await getRepositories().cloud.fetchCloudCatalog({ limit: -1 });
        list.forEach(cloud => {
            const { id, name } = cloud as { id?: unknown; name?: unknown };
            if (typeof id === 'string') rows.set(id, typeof name === 'string' ? name : (rows.get(id) ?? null));
        });
    } catch {
        return [...rows].map(([cloudId, name]) => ({ cloudId, name }));
    }
    return [...rows].map(([cloudId, name]) => ({ cloudId, name }));
};

export const cloudCommand = async ({ io, switchTo }: CommandContext): Promise<number> => {
    const clouds = await cloudRows();
    const server = readSession().context.activeServer;
    const active = server.kind === 'cloud' ? server.cloudId : null;
    if (!switchTo) {
        io.out(JSON.stringify({ active, clouds }));
        return 0;
    }
    if (!clouds.some(cloud => cloud.cloudId === switchTo)) {
        io.err(
            `${switchTo} is not one of your clouds. A device paired for one cloud enters only that cloud; pair again for another.`
        );
        return 1;
    }
    await sessionCommands().switchCloud(switchTo);
    if (!(await waitForCloudSocket(switchTo, CLOUD_SOCKET_TIMEOUT_MS))) {
        io.err(`cloud ${switchTo} did not connect`);
        return 1;
    }
    io.out(JSON.stringify({ active: switchTo }));
    return 0;
};

export const placeCommand = async ({ io, signal, switchTo }: CommandContext): Promise<number> => {
    if (!switchTo) {
        io.out(JSON.stringify(await listSites(signal)));
        return 0;
    }
    await enterSite(switchTo, signal);
    io.out(JSON.stringify({ selected: switchTo }));
    return 0;
};

export const logoutCommand = async ({ io, prompter, profile }: CommandContext): Promise<number> => {
    if (!prompter) {
        io.err('dou logout needs a terminal.');
        return 1;
    }
    const answer = (await prompter.ask('Sign this device out of DoU? (y/N) ')).trim().toLowerCase();
    if (answer !== 'y' && answer !== 'yes') {
        io.err('Nothing changed.');
        return 1;
    }
    await sessionCommands().logout();
    clearAskFiles(profile);
    io.err('Signed out. If another device approved this one, you can also remove it there.');
    return 0;
};
