import { HOST_PORT_NAMES } from '../api';
import type { HostKind, HostPorts } from '../api';

import { browserHostPorts } from './browserHostPorts';

type HostPortName = (typeof HOST_PORT_NAMES)[number];
type ChoicePortName = Exclude<HostPortName, 'checkout'>;

const HOST_KINDS: readonly unknown[] = ['shell', 'browser', 'headless'] satisfies HostKind[];
const CHECKOUT_KINDS: readonly unknown[] = ['store', 'web', 'none'] satisfies HostPorts['checkout']['kind'][];
const CHOICE_PORTS = HOST_PORT_NAMES.filter((name): name is ChoicePortName => name !== 'checkout');

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const undefinedPaths = (value: unknown, path: string): string[] =>
    isPlainObject(value)
        ? Object.entries(value).flatMap(([key, member]) =>
              member === undefined ? [`${path}.${key}`] : undefinedPaths(member, `${path}.${key}`)
          )
        : [];

export const runHostPortsContract = (ports: HostPorts): { expected: unknown; actual: unknown } => {
    const complete = browserHostPorts();
    const portOf = (name: HostPortName): Record<string, unknown> | undefined =>
        (ports as unknown as Partial<Record<HostPortName, Record<string, unknown>>>)[name];
    return {
        expected: {
            ports: [...HOST_PORT_NAMES].sort(),
            absentMembers: [],
            undefinedMembers: [],
            unknownKinds: [],
            osOffTheShell: [],
            checkoutKind: true,
        },
        actual: {
            ports: Object.keys(ports).sort(),
            absentMembers: CHOICE_PORTS.flatMap(name => {
                const port = portOf(name);
                return port
                    ? Object.keys(complete[name])
                          .filter(member => !(member in port))
                          .map(m => `${name}.${m}`)
                    : [];
            }),
            undefinedMembers: HOST_PORT_NAMES.flatMap(name => undefinedPaths(portOf(name), name)),
            unknownKinds: CHOICE_PORTS.filter(name => !HOST_KINDS.includes(portOf(name)?.kind)),
            osOffTheShell: CHOICE_PORTS.filter(name => {
                const port = portOf(name);
                return port !== undefined && 'os' in port && port.kind !== 'shell' && port.os !== null;
            }),
            checkoutKind: CHECKOUT_KINDS.includes(portOf('checkout')?.kind),
        },
    };
};
