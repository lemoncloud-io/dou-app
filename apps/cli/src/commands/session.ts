import { readSession, sessionCommands } from '@chatic/runtime/api';

import type { CommandContext } from '../cli';
import { defaultConnectEnv, findRegistrations, sameProfile } from '../connect/claude';
import { roomCount, scopedSettings } from '@chatic/agent-tools';

import { readRawSettings, sessionPlace } from '../settings/settingsFile';
import { enterCloud, listClouds } from '../clouds';
import { enterSite, listSites } from '../sites';
import { clearAskFiles } from '../ask';

export const statusCommand = async ({ io, profile, stage, status, connectEnv }: CommandContext): Promise<number> => {
    const { auth, context } = readSession();
    const settings = scopedSettings(readRawSettings(profile), sessionPlace());
    const writes =
        settings.tier === 'write' || settings.tier === 'full'
            ? roomCount(settings.writeRooms ?? settings.allowRooms)
            : 0;
    const claude = findRegistrations(connectEnv ?? defaultConnectEnv()).filter(registration =>
        sameProfile(registration.profile, profile, connectEnv?.platform)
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

export const cloudCommand = async ({ io, switchTo }: CommandContext): Promise<number> => {
    if (!switchTo) {
        io.out(JSON.stringify(await listClouds()));
        return 0;
    }
    try {
        await enterCloud(switchTo);
    } catch (error) {
        io.err(error instanceof Error ? error.message : String(error));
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
