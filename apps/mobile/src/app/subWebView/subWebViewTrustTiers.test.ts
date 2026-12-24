import React from 'react';
import { act, render } from '@testing-library/react';

import { SubWebViewScreen } from '../features/subWebView/SubWebViewScreen';
import { SubWebViewService } from '../services/subWebView/SubWebViewService';
import { decideSubWebViewNavigation } from './subWebViewNavigation';

const mockManifestGet = jest.fn();
let mockViewProps: Record<string, any> | undefined;
const mockTexts: unknown[] = [];
const mockTextProps: Record<string, unknown>[] = [];

jest.mock('react-native', () => {
    const passthrough = ({ children }: { children?: unknown }) => children ?? null;
    return {
        View: passthrough,
        Text: ({ children, ...props }: { children?: unknown }) => {
            mockTexts.push(children);
            mockTextProps.push(props);
            return null;
        },
        TouchableOpacity: passthrough,
        StyleSheet: { create: (styles: unknown) => styles },
    };
});
jest.mock('../features/subWebView/SubWebViewLoadCover', () => ({ SubWebViewLoadCover: () => null }));
jest.mock('react-native-safe-area-context', () => ({
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../hooks', () => ({ useResolvedTheme: () => ({ isDark: false, backgroundColor: '#FFFFFF' }) }));
jest.mock('../utils', () => ({ t: (key: string) => key }));
jest.mock('../services', () => ({
    DEFAULT_SUB_WEBVIEW_MANIFEST: { permissions: new Set(), display: 'clean', orientation: 'any' },
    subWebViewService: { close: jest.fn() },
    subWebViewManifestStore: { get: (origin: string) => mockManifestGet(origin) },
}));
jest.mock('./index', () => ({
    SubWebView: (props: Record<string, any>) => {
        mockViewProps = props;
        return null;
    },
}));

const createService = () => {
    let n = 0;
    return new SubWebViewService({ warn: jest.fn(), error: jest.fn() } as any, () => `view-${++n}`);
};

const renderScreen = async (params: Record<string, unknown>) => {
    const navigation = { goBack: jest.fn(), canGoBack: jest.fn(() => true), setOptions: jest.fn() };
    render(
        React.createElement(SubWebViewScreen, {
            route: { params: { viewId: 'view-1', params: {}, ...params } } as any,
            navigation: navigation as any,
        })
    );
    await act(async () => undefined);
};

const barTitle = () => mockTexts.filter(text => text !== '✕').at(-1);
const barTitleProps = () => mockTextProps.filter((_props, i) => mockTexts[i] !== '✕').at(-1);

beforeEach(() => {
    mockManifestGet.mockReset();
    mockViewProps = undefined;
    mockTexts.length = 0;
    mockTextProps.length = 0;
});

describe('opening a sub WebView, by tier', () => {
    it.each([
        ['an external site', 'https://example.com', 'external'],
        ['an external site with a path', 'https://shop.example/app?x=1', 'external'],
        ['the hub', 'https://apps.chatic.io', 'firstParty'],
        ['the dev hub', 'https://apps-dev.chatic.io/', 'firstParty'],
        ['a reviewed page', 'https://dou-raise.apps.chatic.io/a', 'reviewed'],
    ])('opens %s and records its tier', (_label, url, trust) => {
        const result = createService().open({ url });

        expect(result).toEqual({ ok: true, view: expect.objectContaining({ url, trust }) });
    });

    it.each([
        ['userinfo', 'https://user@example.com/'],
        ['a port', 'https://example.com:8443/'],
        ['a backslash', 'https://evil.example\\@foo.apps.chatic.io/'],
        ['an IP literal', 'https://127.0.0.1/'],
    ])('still refuses a url with %s as NOT_ALLOWED', (_label, url) => {
        expect(createService().open({ url })).toEqual({ ok: false, code: 'NOT_ALLOWED' });
    });
});

describe('navigation inside the view', () => {
    const top = (url: string, opened: string) => decideSubWebViewNavigation({ url, isTopFrame: true }, opened);

    it('loads the origin the view was opened on', () => {
        expect(top('https://example.com/next', 'https://example.com')).toBe('load');
    });

    it('hands another https origin to the OS, a reviewed one included', () => {
        expect(top('https://other.example/', 'https://example.com')).toBe('external');
        expect(top('https://foo.apps.chatic.io/', 'https://example.com')).toBe('external');
        expect(top('https://bar.apps.chatic.io/', 'https://foo.apps.chatic.io')).toBe('external');
    });

    it('keeps the hub on its own origin', () => {
        expect(top('https://apps.chatic.io/settings', 'https://apps.chatic.io')).toBe('load');
    });

    describe("in an external site's view", () => {
        const external = (url: string) =>
            decideSubWebViewNavigation({ url, isTopFrame: true }, 'https://www.naver.com', 'external');

        it.each(['https://m.naver.com/', 'https://nid.naver.com/login', 'https://other.example/a'])(
            'keeps %s in the view, as a redirect or a link the site follows',
            url => {
                expect(external(url)).toBe('load');
            }
        );

        it.each([
            'http://m.naver.com/',
            'mailto:a@example.com',
            'tel:+821000000000',
            'https://example.com:8443/',
            'https://127.0.0.1/',
            'https://dou.chatic.io/invite',
            'https://oauth2.eureka.codes/',
            'https://app.chatic.io/pricing',
            'https://apps.chatic.io/',
            'https://quiz.apps-dev.chatic.io/',
        ])('still hands %s to the OS', url => {
            expect(external(url)).toBe('external');
        });

        it.each([
            'chatic://s/home',
            'https://app.chatic.io/s/abc',
            'https://user@m.naver.com/',
            'https://m.naver.com\\@evil.example/',
        ])('still blocks %s', url => {
            expect(external(url)).toBe('block');
        });

        it('does not widen a reviewed or first-party view', () => {
            expect(
                decideSubWebViewNavigation(
                    { url: 'https://m.naver.com/', isTopFrame: true },
                    'https://foo.apps.chatic.io',
                    'reviewed'
                )
            ).toBe('external');
            expect(
                decideSubWebViewNavigation(
                    { url: 'https://m.naver.com/', isTopFrame: true },
                    'https://apps.chatic.io',
                    'firstParty'
                )
            ).toBe('external');
        });
    });
});

describe('the screen, by tier', () => {
    it('fetches no manifest for an external site and loads it at once, with the base set only', async () => {
        mockManifestGet.mockResolvedValue({
            permissions: new Set(['userKey']),
            display: 'clean',
            orientation: 'any',
        });

        await renderScreen({ url: 'https://example.com/a', trust: 'external' });

        expect(mockManifestGet).not.toHaveBeenCalled();
        expect(mockViewProps?.permissions.size).toBe(0);
    });

    it("shows an external site's host in the bar, over any title the page or the web asks for", async () => {
        await renderScreen({ url: 'https://example.com/a', title: 'DoU 로그인', trust: 'external' });

        await act(async () => {
            mockViewProps?.onTitleRequest('DoU 로그인');
            mockViewProps?.onTitleChange('DoU 로그인');
        });

        expect(barTitle()).toBe('example.com');
    });

    it('names no host in the bar while a load toward another origin has not committed', async () => {
        await renderScreen({ url: 'https://www.naver.com', trust: 'external' });

        await act(async () => {
            mockViewProps?.onPageUrlChange(null);
        });
        expect(barTitle()).toBe('');

        await act(async () => {
            mockViewProps?.onPageUrlChange('https://m.naver.com/');
        });
        expect(barTitle()).toBe('m.naver.com');
    });

    it("cuts a long external host at its start, so the site's own domain stays in view", async () => {
        await renderScreen({ url: 'https://www.naver.com', trust: 'external' });

        expect(barTitleProps()?.ellipsizeMode).toBe('head');
    });

    it('follows an external site to the host it navigated to, and keeps the last host for a page with none', async () => {
        await renderScreen({ url: 'https://www.naver.com', trust: 'external' });

        await act(async () => {
            mockViewProps?.onPageUrlChange('https://m.naver.com/');
        });
        expect(barTitle()).toBe('m.naver.com');

        await act(async () => {
            mockViewProps?.onPageUrlChange('about:blank');
        });
        expect(barTitle()).toBe('m.naver.com');
    });

    it("applies the hub's manifest, as for a reviewed page", async () => {
        mockManifestGet.mockResolvedValue({
            name: 'Hub',
            permissions: new Set(),
            display: 'titled',
            orientation: 'any',
        });

        await renderScreen({ url: 'https://apps.chatic.io', trust: 'firstParty' });

        expect(mockManifestGet).toHaveBeenCalledWith('https://apps.chatic.io');
        expect(barTitle()).toBe('Hub');
    });
});
