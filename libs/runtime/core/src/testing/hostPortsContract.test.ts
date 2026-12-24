import { browserHostPorts, runHostPortsContract } from '.';

const broken = (change: (ports: Record<string, unknown>) => void) => {
    const ports: Record<string, unknown> = { ...browserHostPorts() };
    change(ports);
    return runHostPortsContract(ports as unknown as ReturnType<typeof browserHostPorts>).actual;
};

describe('host ports contract', () => {
    it('holds for the test host', () => {
        const { expected, actual } = runHostPortsContract(browserHostPorts());
        expect(actual).toEqual(expected);
    });

    it('catches a member left undefined, at the top or one level in', () => {
        const actual = broken(ports => {
            const host = browserHostPorts();
            ports.media = { ...host.media, picker: undefined };
            ports.signIn = { ...host.signIn, relayOAuth: { handoffLinks: undefined } };
        });
        expect(actual).toMatchObject({ undefinedMembers: ['media.picker', 'signIn.relayOAuth.handoffLinks'] });
    });

    it('catches a member that is not there at all', () => {
        const actual = broken(ports => {
            const { os: _os, ...appShell } = browserHostPorts().appShell;
            ports.appShell = appShell;
        });
        expect(actual).toMatchObject({ absentMembers: ['appShell.os'] });
    });

    it('catches a kind outside the union and an os off the shell', () => {
        const actual = broken(ports => {
            const host = browserHostPorts();
            ports.links = { ...host.links, kind: 'page' };
            ports.appShell = { ...host.appShell, os: 'ios' };
        });
        expect(actual).toMatchObject({ unknownKinds: ['links'], osOffTheShell: ['appShell'] });
    });

    it('catches a missing port, an extra one and an unknown checkout, without throwing', () => {
        const actual = broken(ports => {
            delete ports.push;
            ports.extra = {};
            ports.checkout = { kind: 'sideload' };
        });
        expect(actual).toMatchObject({ unknownKinds: ['push'], checkoutKind: false });
        expect((actual as { ports: string[] }).ports).toContain('extra');
        expect((actual as { ports: string[] }).ports).not.toContain('push');
    });
});
