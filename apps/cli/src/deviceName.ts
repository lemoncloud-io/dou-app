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

export const cliDeviceName = (host: DeviceNameHost = defaultDeviceNameHost()): string => {
    const own = (host.platform === 'darwin' ? tidy(host.computerName()) : '') || tidy(host.hostname());
    if (own) return `${own} · DoU CLI`;
    const os = OS_LABEL[host.platform];
    return os ? `DoU CLI · ${os}` : 'DoU CLI';
};
