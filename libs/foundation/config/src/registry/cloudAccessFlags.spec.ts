import { ConfigRegistry } from '.';
import { RemoteCache } from '../lanes/RemoteCache';
import { ConfigResolver } from '../resolve/ConfigResolver';
import { ConfigStore } from '../store/ConfigStore';
import type { Stage } from '../types';
import { ALL_MODULES } from './modules';

const PHONE_VERIFY = 'feature.auth.inviteAcceptPhoneVerify';
const GUEST_SAVE = 'feature.auth.guestCloudSave';

const build = (stage: Stage) => {
    const store = new ConfigStore();
    const remote = new RemoteCache();
    const resolver = new ConfigResolver(ConfigRegistry.merge(ALL_MODULES), store, remote, {
        stage: () => stage,
        buildStage: () => stage,
        platform: () => 'web',
        raw: () => undefined,
        wired: () => ({ shell: true, local: true, server: true }),
    });
    const serverSends = (entries: Record<string, boolean>) =>
        remote.accept({
            schemaVersion: 1,
            ttlSec: 600,
            entries: Object.fromEntries(Object.entries(entries).map(([key, value]) => [key, { value }])),
        });
    const flags = () => ({
        phoneVerify: resolver.snapshot(PHONE_VERIFY)?.value,
        guestSave: resolver.snapshot(GUEST_SAVE)?.value,
    });
    return { store, serverSends, flags };
};

describe('cloud access flags', () => {
    it('H1: checks no phone but offers the cloud save in production when nothing changes them', () => {
        expect(build('PROD').flags()).toEqual({ phoneVerify: false, guestSave: true });
    });

    it('H2: turns on the phone check when the server sends it', () => {
        const { serverSends, flags } = build('PROD');

        serverSends({ [PHONE_VERIFY]: true });

        expect(flags()).toEqual({ phoneVerify: true, guestSave: true });
    });

    it('H3: turns off the cloud save alone when the server sends only that', () => {
        const { serverSends, flags } = build('PROD');

        serverSends({ [GUEST_SAVE]: false });

        expect(flags()).toEqual({ phoneVerify: false, guestSave: false });
    });

    it('H4: goes back to the defaults when the server stops sending them', () => {
        const { serverSends, flags } = build('PROD');
        serverSends({ [PHONE_VERIFY]: true, [GUEST_SAVE]: false });

        serverSends({});

        expect(flags()).toEqual({ phoneVerify: false, guestSave: true });
    });

    it('H4: follows the server when it flips both', () => {
        const { serverSends, flags } = build('PROD');
        serverSends({ [PHONE_VERIFY]: true, [GUEST_SAVE]: false });

        serverSends({ [PHONE_VERIFY]: false, [GUEST_SAVE]: true });

        expect(flags()).toEqual({ phoneVerify: false, guestSave: true });
    });

    it.each<[string, string]>([
        [PHONE_VERIFY, GUEST_SAVE],
        [GUEST_SAVE, PHONE_VERIFY],
    ])('lets a developer turn %s off in DEV while %s stays on', (off, on) => {
        const { store, flags } = build('DEV');

        store.write('local', off, false);

        const values = flags();
        const byKey: Record<string, unknown> = { [PHONE_VERIFY]: values.phoneVerify, [GUEST_SAVE]: values.guestSave };
        expect(byKey[off]).toBe(false);
        expect(byKey[on]).toBe(true);
    });
});
