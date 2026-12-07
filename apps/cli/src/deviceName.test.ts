import { cliDeviceName, deviceNameFor } from './deviceName';
import type { DeviceNameHost } from './deviceName';

const host = (overrides: Partial<DeviceNameHost> = {}): DeviceNameHost => ({
    platform: 'darwin',
    computerName: () => 'Mina의 MacBook Pro\n',
    hostname: () => 'Minas-MacBook-Pro.local',
    ...overrides,
});

describe('the name the web shows for this computer', () => {
    it('uses the macOS computer name people set in System Settings', () => {
        expect(cliDeviceName(host())).toBe('Mina의 MacBook Pro · DoU CLI');
    });

    it('falls back to the host name without .local', () => {
        expect(cliDeviceName(host({ computerName: () => null }))).toBe('Minas-MacBook-Pro · DoU CLI');
        expect(cliDeviceName(host({ platform: 'linux', hostname: () => 'build-box' }))).toBe('build-box · DoU CLI');
    });

    it('names the system when the computer has no name', () => {
        expect(cliDeviceName(host({ computerName: () => '  ', hostname: () => '' }))).toBe('DoU CLI · macOS');
        expect(cliDeviceName(host({ platform: 'aix', hostname: () => '' }))).toBe('DoU CLI');
    });

    it('keeps a long name short', () => {
        const name = cliDeviceName(host({ computerName: () => 'x'.repeat(100) }));
        expect(name).toBe(`${'x'.repeat(59)}… · DoU CLI`);
    });
});

describe('the name for the desktop app', () => {
    it('ends with DoU Agent instead of DoU CLI', () => {
        expect(deviceNameFor('agent', host())).toBe('Mina의 MacBook Pro · DoU Agent');
        expect(deviceNameFor('agent', host({ computerName: () => null, hostname: () => '' }))).toBe(
            'DoU Agent · macOS'
        );
    });
});
