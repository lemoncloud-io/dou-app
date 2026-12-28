import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';

import { host } from '@chatic/runtime/api';

import * as facade from '../facade';

import {
    browserHostPorts,
    browserLinks,
    browserMedia,
    browserPush,
    browserSignIn,
    fakeRuntime,
    fakeRuntimeModule,
    publishTestHostPorts,
    resetTestHostPorts,
} from '.';

afterEach(() => resetTestHostPorts());

describe('fakeRuntime', () => {
    it('keeps the real members of a group the test does not touch', () => {
        const runtime = fakeRuntime({ data: { useRuntimeRepositories: () => 'repos' } });

        expect(runtime.data.useRuntimeRepositories()).toBe('repos');
        expect(runtime.data.getCloudRepositories).toBe(facade.data.getCloudRepositories);
        expect(runtime.session).toEqual({ ...facade.session });
    });

    it('re-reads a group the test gives as a getter on every access', () => {
        let paired = false;
        const runtime = fakeRuntime({
            get session() {
                return { useIsPairedSession: () => paired };
            },
        });

        expect(runtime.session.useIsPairedSession()).toBe(false);
        paired = true;
        expect(runtime.session.useIsPairedSession()).toBe(true);
        expect(runtime.session.useGlobalSession).toBe(facade.session.useGlobalSession);
    });

    it('answers a port the test names, getter or value', () => {
        let native = false;
        const runtime = fakeRuntime({
            links: { kind: 'shell' },
            get signIn() {
                return { kind: native ? 'shell' : 'browser', os: null };
            },
        });

        expect(runtime.links.kind).toBe('shell');
        expect(runtime.signIn.kind).toBe('browser');
        native = true;
        expect(runtime.signIn.kind).toBe('shell');
    });

    it("lays push members on the push hooks, the rest of the port staying a browser's", () => {
        const deviceToken = { fetch: async () => 'token' };
        const runtime = fakeRuntime({ push: { kind: 'shell', deviceToken } });

        expect(runtime.push.kind).toBe('shell');
        expect(runtime.push.deviceToken).toBe(deviceToken);
        expect(runtime.push.notifications).toBeNull();
        expect(runtime.push.useDeviceTokenRegistration).toBe(facade.push.useDeviceTokenRegistration);
    });

    it("reads a browser's ports while nothing is published", () => {
        const runtime = fakeRuntime();

        expect(runtime.checkout).toEqual({ kind: 'none' });
        expect(runtime.signIn).toEqual(browserSignIn());
        expect(runtime.push.kind).toBe('browser');
        expect(runtime.push).toMatchObject(browserPush());
    });

    it('reads the published ports once a test publishes them', () => {
        const runtime = fakeRuntime();
        const localBanner = { present: () => undefined };
        const published = publishTestHostPorts({
            media: { ...browserMedia(), kind: 'shell' },
            push: { ...browserPush(), kind: 'shell', localBanner },
        });

        expect(runtime.media).toBe(published.media);
        expect(runtime.push.kind).toBe('shell');
        expect(runtime.push.localBanner).toBe(localBanner);
        expect(runtime.ports().media).toBe(published.media);
        expect(runtime.ports().push).toBe(published.push);
    });

    it('answers the same port from ports() as from runtime, given, getter or left out', () => {
        const links = { ...browserLinks(), openUrl: jest.fn() };
        let native = false;
        const runtime = fakeRuntime({
            links,
            get signIn() {
                return { ...browserSignIn(), kind: native ? 'shell' : 'browser' };
            },
        });

        expect(runtime.ports().links).toBe(links);
        expect(runtime.ports().media).toBe(runtime.media);
        native = true;
        expect(runtime.ports().signIn.kind).toBe('shell');
    });

    it('lays the push members a test gives on the push port of ports()', () => {
        const deviceToken = { fetch: async () => 'token' };
        const runtime = fakeRuntime({ push: { kind: 'shell', deviceToken } });

        expect(runtime.ports().push).toEqual({ ...browserPush(), kind: 'shell', deviceToken });
        expect(runtime.ports().push).toBe(runtime.ports().push);
    });

    it.each([
        ['a port runtime also names', { links: browserLinks() }, 'give links as { links: fake }'],
        ['push', { push: browserPush() }, 'give push as { push: fake }'],
        ['a name that is no host port', { nowhere: {} }, 'ports.nowhere is not a host port'],
        ['a function', (() => ({})) as unknown as Record<string, unknown>, 'give ports as an object'],
    ])('refuses %s under ports, rather than leaving the fake unused', (_case, ports, message) => {
        expect(() => fakeRuntime({ ports })).toThrow(message);
    });
});

describe('fakeRuntimeModule', () => {
    it('keeps the domain values real beside the fake runtime', () => {
        const module = fakeRuntimeModule({ connection: { RELAY_SLOT: 'relay' } });

        expect(module.RELAY_CLOUD_ID).toBe(jest.requireActual('@chatic/data-model').RELAY_CLOUD_ID);
        expect(module.isCloudDm).toBe(jest.requireActual('@chatic/data-model').isCloudDm);
        expect(module.runtime.connection.RELAY_SLOT).toBe('relay');
    });
});

describe('publishTestHostPorts', () => {
    it("publishes a browser's ports with the test's on top, replacing an earlier publish", () => {
        publishTestHostPorts({ signIn: { ...browserSignIn(), kind: 'shell', os: 'ios' } });
        const ports = publishTestHostPorts({ checkout: { kind: 'web', open: jest.fn() } });

        expect(ports.signIn).toEqual(browserHostPorts().signIn);
        expect(ports.checkout.kind).toBe('web');
        expect(facade.checkout).toBe(host.ports.checkout);
    });

    it('is undone by resetTestHostPorts', () => {
        publishTestHostPorts();
        resetTestHostPorts();

        expect(host.isPublished).toBe(false);
        expect(() => facade.signIn.kind).toThrow('before the app');
    });
});

describe('fakeRuntime switch guard', () => {
    it('reads the selection from the session group the test faked', () => {
        const runtime = fakeRuntime({
            session: { getGlobalSessionContext: () => ({ cloud: { cloudId: 'c9', siteId: 'p9' } }) },
        });
        const { result } = renderHook(() => runtime.data.useSwitchGuard(), {
            wrapper: ({ children }: { children: ReactNode }) =>
                createElement(QueryClientProvider, { client: new QueryClient() }, children),
        });

        expect(result.current.liveSelection()).toEqual({ cloudId: 'c9', placeId: 'p9' });
    });

    it('keeps a guard the test gives', () => {
        const useSwitchGuard = () => ({ switchesSettled: async () => undefined, liveSelection: () => null });
        const runtime = fakeRuntime({ data: { useSwitchGuard } });

        expect(runtime.data.useSwitchGuard).toBe(useSwitchGuard);
    });
});

describe('fakeRuntime channel mutations', () => {
    it('writes through the repositories the test faked', async () => {
        const deleteChannel = jest.fn(async () => ({ id: 'C1' }));
        const runtime = fakeRuntime({
            data: { useRuntimeRepositories: () => ({ channel: { deleteChannel }, join: {} }) },
            session: { useSessionSelection: () => ({ selectedCloudId: 'c1', selectedSiteId: 'p1' }) },
        });
        const { result } = renderHook(() => runtime.data.useChannelMutations(), {
            wrapper: ({ children }: { children: ReactNode }) =>
                createElement(QueryClientProvider, { client: new QueryClient() }, children),
        });

        await result.current.deleteChannel({ channelId: 'C1' } as never);

        expect(deleteChannel).toHaveBeenCalledWith({ channelId: 'C1' });
    });
});

describe('fakeRuntime profile, catalog and DM hooks', () => {
    const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: new QueryClient() }, children);

    it('reads the profile through the repositories and session the test faked', () => {
        const observeItem = jest.fn(() => () => undefined);
        const runtime = fakeRuntime({
            data: { useRuntimeRepositories: () => ({ profile: { observeItem, getMyProfile: jest.fn() } }) },
            session: {
                useSessionSelection: () => ({ selectedSiteId: 's1' }),
                useSessionIdentity: () => ({ userId: 'u1' }),
            },
            connection: { useRuntimeSocketState: () => ({ isVerified: false }) },
        });

        renderHook(() => runtime.data.useMyProfile());

        expect(observeItem).toHaveBeenCalledWith('s1@u1', expect.any(Function));
    });

    it('starts a DM through the switch guard the test gave', () => {
        const runtime = fakeRuntime({
            data: {
                useRuntimeRepositories: () => ({ channel: {} }),
                useSwitchGuard: () => ({ switchesSettled: async () => undefined, liveSelection: () => null }),
            },
            session: {
                useGlobalSession: () => ({ cloud: { cloudId: 'c1' } }),
                useSessionSelection: () => ({ selectedSiteId: null }),
            },
        });

        const { result } = renderHook(() => runtime.data.useStartDm({ requirePlace: true }), { wrapper });

        expect(result.current.isAvailable).toBe(false);
        expect(result.current.canOpenSelf).toBe(false);
    });
});
