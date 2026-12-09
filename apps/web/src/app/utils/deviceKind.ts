export type DeviceKind = 'phone' | 'tablet' | 'desktop' | 'web' | 'cli' | 'unknown';

interface DeviceTraits {
    kind?: string;
    platform?: string;
    name?: string;
    userAgent?: string;
    purpose?: string;
}

const TABLET = /\bipad\b|\btablet\b/i;
const PHONE_PLATFORMS = new Set(['ios', 'android', 'mobile']);
const DESKTOP_PLATFORMS = new Set(['desktop', 'macos', 'windows', 'linux', 'tauri']);

export const deviceKindOf = (device: DeviceTraits): DeviceKind => {
    if (device.kind === 'cli' || device.purpose === 'debug') return 'cli';
    if (TABLET.test(`${device.name ?? ''} ${device.userAgent ?? ''}`)) return 'tablet';
    if (device.kind === 'mobile' || (device.platform && PHONE_PLATFORMS.has(device.platform))) return 'phone';
    if (device.kind === 'desktop' || (device.platform && DESKTOP_PLATFORMS.has(device.platform))) return 'desktop';
    if (device.kind === 'web' || device.platform === 'web') return 'web';
    return 'unknown';
};

export const deviceKindKey = (device: DeviceTraits): string => `pairing.devices.kind.${deviceKindOf(device)}`;
