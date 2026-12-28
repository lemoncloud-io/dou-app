import { HOST_PORT_NAMES, host } from '../api';
import type { HostPorts } from '../api';

import * as domain from '../api/domain';
import * as facade from '../api/facade';

import { browserHostPorts } from './browserHostPorts';
import { browserAppShell } from './hostPorts/appShell';
import { browserDiagnostics } from './hostPorts/diagnostics';
import { browserFiles } from './hostPorts/files';
import { browserLinks } from './hostPorts/links';
import { browserMedia } from './hostPorts/media';
import { browserPush } from './hostPorts/push';
import { browserSignIn } from './hostPorts/signIn';

import type * as RuntimeModule from '../index';

type Runtime = typeof facade;
type RuntimeShape = Pick<Runtime, (typeof NAMESPACE_GROUPS)[number]>;

const NAMESPACE_GROUPS = [
    'boot',
    'session',
    'connection',
    'data',
    'sync',
    'push',
    'report',
    'settings',
    'avatar',
] as const;

type PortName = (typeof HOST_PORT_NAMES)[number];
type BoundPort = Exclude<PortName & keyof Runtime, 'push'>;
const BOUND_PORTS = HOST_PORT_NAMES.filter((name): name is BoundPort => name !== 'push' && name in facade);

export type RuntimeOverrides<R = Runtime> = { [G in keyof R]?: Record<string, unknown> };

export { browserHostPorts };
export { runHostPortsContract } from './hostPortsContract';

export { browserAppShell, browserDiagnostics, browserFiles, browserLinks, browserMedia, browserPush, browserSignIn };

export const publishTestHostPorts = (overrides: Partial<HostPorts> = {}): Readonly<HostPorts> => {
    host.resetForTests();
    host.publish({ ...browserHostPorts(), ...overrides });
    return host.ports;
};

export const resetTestHostPorts = (): void => host.resetForTests();

const groupView = (
    source: RuntimeShape,
    group: (typeof NAMESPACE_GROUPS)[number],
    over: object | undefined,
    fallback: HostPorts
) => {
    const view: Record<string, unknown> = { ...source[group] };
    if (group === 'push') {
        for (const field of Object.keys(fallback.push) as (keyof HostPorts['push'])[]) {
            Object.defineProperty(view, field, {
                enumerable: true,
                configurable: true,
                get: () => (host.isPublished ? source.push[field] : fallback.push[field]),
            });
        }
    }
    if (over) Object.defineProperties(view, Object.getOwnPropertyDescriptors(over));
    return view;
};

const laterPortsOf = (overrides: { ports?: Record<string, unknown> }): Record<string, unknown> => {
    const given: unknown = overrides.ports ?? {};
    if (typeof given !== 'object') {
        throw new Error('[fakeRuntime] give ports as an object, { ports: { <port>: fake } }');
    }
    for (const name of Object.keys(given as object)) {
        if (name in facade) {
            throw new Error(`[fakeRuntime] give ${name} as { ${name}: fake }, not under ports`);
        }
        if (!(HOST_PORT_NAMES as readonly string[]).includes(name)) {
            throw new Error(`[fakeRuntime] ports.${name} is not a host port`);
        }
    }
    return given as Record<string, unknown>;
};

const portsView = (
    runtime: Record<string, unknown>,
    overrides: RuntimeOverrides<RuntimeShape & Pick<Runtime, 'ports'>>,
    fallback: HostPorts
): HostPorts => {
    laterPortsOf(overrides);
    const published = (): Readonly<HostPorts> => (host.isPublished ? host.ports : fallback);
    const push = {} as HostPorts['push'];
    for (const field of Object.keys(fallback.push) as (keyof HostPorts['push'])[]) {
        Object.defineProperty(push, field, {
            enumerable: true,
            get: () => (runtime.push as HostPorts['push'])[field],
        });
    }
    const read = (name: PortName): unknown => {
        if (name === 'push') return 'push' in overrides ? push : published().push;
        if (name in facade) return runtime[name];
        const given = laterPortsOf(overrides);
        return name in given ? given[name] : published()[name];
    };
    const view = {};
    for (const name of HOST_PORT_NAMES) {
        Object.defineProperty(view, name, { enumerable: true, get: () => read(name) });
    }
    return view as HostPorts;
};

export const fakeRuntimeOf = <R extends RuntimeShape>(source: R, overrides: RuntimeOverrides<R> = {}): R => {
    const fallback = browserHostPorts();
    const runtime: Record<string, unknown> = {};

    for (const group of NAMESPACE_GROUPS) {
        const given = Object.getOwnPropertyDescriptor(overrides, group);
        const getOverride = given?.get;
        if (getOverride) {
            Object.defineProperty(runtime, group, {
                enumerable: true,
                get: () => groupView(source, group, getOverride.call(overrides), fallback),
            });
        } else {
            runtime[group] = groupView(source, group, given?.value, fallback);
        }
    }

    for (const port of BOUND_PORTS) {
        const given = Object.getOwnPropertyDescriptor(overrides, port);
        Object.defineProperty(
            runtime,
            port,
            given
                ? { ...given, enumerable: true }
                : { enumerable: true, get: () => (host.isPublished ? host.ports[port] : fallback[port]) }
        );
    }

    const ports = portsView(runtime, overrides, fallback);
    runtime.ports = () => ports;

    return runtime as unknown as R;
};

export const fakeRuntime = (overrides: RuntimeOverrides = {}): Runtime => fakeRuntimeOf(facade, overrides);

export const fakeRuntimeModule = (overrides: RuntimeOverrides = {}): typeof RuntimeModule => ({
    ...domain,
    runtime: fakeRuntime(overrides),
});
