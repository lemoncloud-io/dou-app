import { ConfigRegistry, findPolicyViolations } from '.';
import { RemoteCache } from '../lanes/RemoteCache';
import { ConfigResolver } from '../resolve/ConfigResolver';
import { ConfigStore } from '../store/ConfigStore';
import type { Stage } from '../types';
import { ALL_MODULES } from './modules';

const resolveInStage = (key: string, stage: Stage): unknown =>
    new ConfigResolver(ConfigRegistry.merge(ALL_MODULES), new ConfigStore(), new RemoteCache(), {
        stage: () => stage,
        buildStage: () => stage,
        platform: () => 'web',
        raw: () => undefined,
        wired: () => ({ shell: true, local: true, server: true }),
    }).snapshot(key)?.value;

describe('ALL_MODULES — the full registry', () => {
    it('declares the expected number of keys', () => {
        const registry = ConfigRegistry.merge(ALL_MODULES);

        expect(registry.keys()).toHaveLength(130);
    });

    it('도메인 사이에 중복 키가 없다', () => {
        const onDuplicateKey = jest.fn();

        ConfigRegistry.merge(ALL_MODULES, onDuplicateKey);

        expect(onDuplicateKey).not.toHaveBeenCalled();
    });

    it('성립하지 않는 조합이 없다', () => {
        const registry = ConfigRegistry.merge(ALL_MODULES);

        expect(findPolicyViolations(registry)).toEqual([]);
    });

    it('이름과 설명이 빈 키가 없다', () => {
        const registry = ConfigRegistry.merge(ALL_MODULES);

        const blank = registry.keys().filter(key => {
            const entry = registry.get(key);
            return !entry?.title.trim() || !entry.description.trim();
        });

        expect(blank).toEqual([]);
    });

    it('keeps the surface distribution the registry doc states', () => {
        const registry = ConfigRegistry.merge(ALL_MODULES);
        const counts: Record<string, number> = { user: 0, labs: 0, dev: 0, internal: 0 };
        for (const key of registry.keys()) {
            const surface = registry.get(key)?.surface;
            if (surface) counts[surface] = (counts[surface] ?? 0) + 1;
        }

        expect(counts).toEqual({ user: 5, labs: 2, dev: 101, internal: 22 });
    });

    it.each<[Stage, boolean]>([
        ['LOCAL', true],
        ['DEV', true],
        ['PROD', true],
    ])('shows device pairing in %s: %s', (stage, on) => {
        expect(resolveInStage('feature.auth.devicePairing', stage)).toBe(on);
    });

    it.each<[Stage, boolean]>([
        ['LOCAL', true],
        ['DEV', true],
        ['PROD', false],
    ])('shows email login in %s: %s', (stage, on) => {
        expect(resolveInStage('feature.auth.emailLogin', stage)).toBe(on);
    });

    it.each<[Stage, boolean]>([
        ['LOCAL', true],
        ['DEV', true],
        ['PROD', false],
    ])('checks the phone on cloud invites in %s: %s', (stage, on) => {
        expect(resolveInStage('feature.auth.inviteAcceptPhoneVerify', stage)).toBe(on);
    });

    it.each<Stage>(['LOCAL', 'DEV', 'PROD'])('offers the cloud save in %s', stage => {
        expect(resolveInStage('feature.auth.guestCloudSave', stage)).toBe(true);
    });

    it.each<[Stage, boolean]>([
        ['LOCAL', true],
        ['DEV', true],
        ['PROD', false],
    ])('shows the one-screen login in %s: %s', (stage, on) => {
        expect(resolveInStage('feature.auth.oneScreenLogin', stage)).toBe(on);
    });

    it.each<[Stage, boolean]>([
        ['LOCAL', true],
        ['DEV', true],
        ['PROD', false],
    ])('shows the reworked account screens in %s: %s', (stage, on) => {
        expect(resolveInStage('feature.auth.accountScreens', stage)).toBe(on);
    });

    it.each<[Stage, boolean]>([
        ['LOCAL', true],
        ['DEV', true],
        ['PROD', true],
    ])('shows the mini app tab in %s: %s', (stage, on) => {
        expect(resolveInStage('feature.miniApp.tab', stage)).toBe(on);
    });

    it.each<[Stage, boolean]>([
        ['LOCAL', true],
        ['DEV', true],
        ['PROD', false],
    ])('draws the mini app tab as an icon grid in %s: %s', (stage, on) => {
        expect(resolveInStage('feature.miniApp.tabV2', stage)).toBe(on);
    });

    it.each<[Stage, string]>([
        ['LOCAL', 'chatic-dev'],
        ['DEV', 'chatic-dev'],
        ['PROD', 'chatic'],
    ])('opens the %s desktop channel with the %s scheme, without a build variable', (stage, scheme) => {
        expect(resolveInStage('net.deeplink.desktopProtocol', stage)).toBe(scheme);
    });

    it.each<[Stage, string]>([
        ['LOCAL', 'dou-tauri-dev'],
        ['DEV', 'dou-tauri-dev'],
        ['PROD', 'dou-tauri'],
    ])('opens the %s Tauri channel with the %s scheme', (stage, scheme) => {
        expect(resolveInStage('net.deeplink.tauriProtocol', stage)).toBe(scheme);
    });

    it.each<[Stage, string]>([
        ['LOCAL', 'dou-studio-dev'],
        ['DEV', 'dou-studio-dev'],
        ['PROD', 'dou-studio'],
    ])('opens the %s DoU Studio channel with the %s scheme', (stage, scheme) => {
        expect(resolveInStage('net.deeplink.studioProtocol', stage)).toBe(scheme);
    });
});
