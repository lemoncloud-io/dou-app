import { execFileSync } from 'node:child_process';
import { hostname } from 'node:os';

export interface DeviceNameHost {
    platform: NodeJS.Platform;
    computerName(): string | null;
    hostname(): string;
}

const MAX_NAME = 60;

const OS_LABEL: Partial<Record<NodeJS.Platform, string>> = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' };

export const defaultDeviceNameHost = (): DeviceNameHost => ({
    platform: process.platform,
    computerName: () => {
        try {
            return execFileSync('/usr/sbin/scutil', ['--get', 'ComputerName'], {
                encoding: 'utf8',
                timeout: 2000,
                stdio: ['ignore', 'pipe', 'ignore'],
            });
        } catch {
            return null;
        }
    },
    hostname,
});

const tidy = (name: string | null | undefined): string => {
    const clean = (name ?? '')
        .replace(/\.local$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
    return clean.length > MAX_NAME ? `${clean.slice(0, MAX_NAME - 1)}…` : clean;
};

export type DeviceClient = 'cli' | 'agent';

const CLIENT_LABEL: Record<DeviceClient, string> = { cli: 'DoU CLI', agent: 'DoU Agent' };

export const deviceNameFor = (client: DeviceClient, host: DeviceNameHost = defaultDeviceNameHost()): string => {
    const label = CLIENT_LABEL[client];
    const own = (host.platform === 'darwin' ? tidy(host.computerName()) : '') || tidy(host.hostname());
    if (own) return `${own} · ${label}`;
    const os = OS_LABEL[host.platform];
    return os ? `${label} · ${os}` : label;
};

export const cliDeviceName = (host: DeviceNameHost = defaultDeviceNameHost()): string => deviceNameFor('cli', host);
