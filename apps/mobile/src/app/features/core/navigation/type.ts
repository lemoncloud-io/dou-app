import type { SubWebViewMiniApp } from '@chatic/bridge-messages';
import type { SubWebViewTrust } from '@chatic/mini-app-protocol';

export type RootStackParamList = {
    Main: undefined;
    SubWebView: {
        viewId: string;
        url: string;
        title?: string;
        params: Record<string, unknown>;
        appId?: string;
        miniApp?: SubWebViewMiniApp;
        trust: SubWebViewTrust;
    };
};
