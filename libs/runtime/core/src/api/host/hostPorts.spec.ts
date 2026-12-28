import * as bindings from './hostPorts';
import { HOST_PORT_NAMES } from './ports';

import type { HostPorts } from './ports';

const { HostFacade, host } = bindings;

const none = (): HostPorts => ({
    checkout: { kind: 'none' },
    media: { kind: 'browser' } as HostPorts['media'],
    files: { kind: 'browser' } as HostPorts['files'],
    links: { kind: 'browser' } as HostPorts['links'],
    appShell: { kind: 'browser', os: null } as HostPorts['appShell'],
    signIn: { kind: 'browser', os: null } as HostPorts['signIn'],
    diagnostics: { kind: 'browser' } as HostPorts['diagnostics'],
    push: {
        kind: 'browser',
        notifications: null,
        deviceToken: null,
        tokenRenewal: null,
        localBanner: null,
        cloudMarks: null,
    },
});

const shellPush = (): HostPorts['push'] => ({
    kind: 'shell',
    notifications: { onReceive: () => () => undefined },
    deviceToken: { fetch: async () => 'token' },
    tokenRenewal: { onRenew: () => () => undefined },
    localBanner: { present: () => undefined },
    cloudMarks: { fetch: async () => [] },
});

const pushMembers = {
    notifications: () => bindings.pushNotifications,
    deviceToken: () => bindings.pushDeviceToken,
    tokenRenewal: () => bindings.pushTokenRenewal,
    localBanner: () => bindings.pushLocalBanner,
    cloudMarks: () => bindings.pushCloudMarks,
} as const;

describe('host', () => {
    it('refuses a read before the entry point publishes', () => {
        const facade = new HostFacade();

        expect(facade.isPublished).toBe(false);
        expect(() => facade.ports).toThrow('before the app');
    });

    it('returns what was published, frozen', () => {
        const facade = new HostFacade();
        const ports = none();

        facade.publish(ports);

        expect(facade.isPublished).toBe(true);
        expect(facade.ports).toEqual(ports);
        expect(Object.isFrozen(facade.ports)).toBe(true);
    });

    it('refuses a second publish and keeps the first', () => {
        const facade = new HostFacade();
        facade.publish(none());
        const first = facade.ports;

        expect(() => facade.publish(none())).toThrow('already published');
        expect(facade.ports).toBe(first);
    });

    it('can be published again after a test reset', () => {
        const facade = new HostFacade();
        facade.publish(none());
        facade.resetForTests();

        expect(facade.isPublished).toBe(false);
        expect(() => facade.publish(none())).not.toThrow();
    });
});

describe('ports(), which runtime re-exports', () => {
    afterEach(() => host.resetForTests());

    it('throws before the publish, naming the missed step', () => {
        expect(() => bindings.ports()).toThrow('published them (host.publish)');
    });

    it.each(HOST_PORT_NAMES)('carries the very %s port host.ports holds', name => {
        const published = none();
        host.publish(published);

        expect(bindings.ports()[name]).toBe(host.ports[name]);
        expect(bindings.ports()[name]).toBe(published[name]);
    });

    it('throws again after a test reset', () => {
        host.publish(none());
        host.resetForTests();

        expect(() => bindings.ports()).toThrow('published them (host.publish)');
    });
});

describe('the port bindings runtime.<port> re-exports', () => {
    afterEach(() => host.resetForTests());

    const objectBindings = {
        checkout: () => bindings.checkoutPort,
        media: () => bindings.mediaPort,
        files: () => bindings.filesPort,
        links: () => bindings.linksPort,
        appShell: () => bindings.appShellPort,
        signIn: () => bindings.signInPort,
        diagnostics: () => bindings.diagnosticsPort,
    } as const;

    it('are these seven objects and no more: a later port is read through ports()', () => {
        const exported = Object.keys(bindings).filter(name => name.endsWith('Port'));

        expect(exported.sort()).toEqual(
            Object.keys(objectBindings)
                .map(name => `${name}Port`)
                .sort()
        );
        expect(HOST_PORT_NAMES).toEqual(expect.arrayContaining(Object.keys(objectBindings)));
    });

    it.each(Object.entries(objectBindings))('%s throws on a read before the publish, naming the port', (name, read) => {
        expect(() => (read() as { kind: unknown }).kind).toThrow(`published them (host.publish): ${name}.kind`);
    });

    it('leaves the push kind unset before the publish', () => {
        expect(bindings.pushKind).toBeUndefined();
    });

    it.each(Object.entries(pushMembers))(
        'push.%s throws on use before the publish, naming the member',
        (name, read) => {
            expect(() => (read() as unknown as { anything: unknown }).anything).toThrow(
                `published them (host.publish): push.${name}.anything`
            );
        }
    );

    it.each(Object.entries(objectBindings))('%s is the very object host.ports holds once published', (name, read) => {
        host.publish(none());

        expect(read()).toBe(host.ports[name as keyof typeof objectBindings]);
    });

    it('carries the published push kind', () => {
        host.publish({ ...none(), push: shellPush() });

        expect(bindings.pushKind).toBe('shell');
    });

    it.each(Object.entries(pushMembers))('push.%s is the very member host.ports holds once published', (name, read) => {
        host.publish({ ...none(), push: shellPush() });

        expect(read()).not.toBeNull();
        expect(read()).toBe(host.ports.push[name as keyof typeof pushMembers]);
    });

    it.each(Object.entries(pushMembers))("push.%s carries a host's null as null", (_name, read) => {
        host.publish(none());

        expect(read()).toBeNull();
    });

    it('returns to unpublished on a test reset', () => {
        host.publish({ ...none(), push: shellPush() });
        host.resetForTests();

        expect(() => bindings.signInPort.kind).toThrow('before the app');
        expect(bindings.pushKind).toBeUndefined();
        expect(() => bindings.pushDeviceToken?.fetch).toThrow('before the app');
    });

    it('stays printable before the publish', () => {
        const port = bindings.checkoutPort as unknown as Record<string, unknown>;

        expect(port.then).toBeUndefined();
        expect(port.toJSON).toBeUndefined();
        expect(port.asymmetricMatch).toBeUndefined();
    });

    it('is left alone by a holder a test makes for itself', () => {
        const own = new HostFacade();
        own.publish({ ...none(), push: shellPush() });

        expect(bindings.pushKind).toBeUndefined();
        expect(() => bindings.pushNotifications?.onReceive).toThrow('before the app');
        expect(() => bindings.mediaPort.kind).toThrow('before the app');
    });
});
