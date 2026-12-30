import type { SubWebViewCloseReason, SubWebViewMenuAction, SubWebViewMiniApp } from '@chatic/bridge-messages';

import {
    fitsSubWebViewData,
    isSubWebViewAppId,
    isSubWebViewParams,
    subWebViewTrustOf,
} from '@chatic/mini-app-protocol';

import type {
    ISubWebViewService,
    SubWebViewCloseResult,
    SubWebViewEntry,
    SubWebViewEvent,
    SubWebViewLogger,
    SubWebViewOpenResult,
} from './types';

export const SUB_WEBVIEW_MINI_APP_NAME_MAX = 100;
export const SUB_WEBVIEW_MINI_APP_ICON_MAX = 2048;

const miniAppOf = (value: unknown): SubWebViewMiniApp | null => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const { name, icon, mine, detail, favorite } = value as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim() || name.length > SUB_WEBVIEW_MINI_APP_NAME_MAX) return null;
    if (icon !== undefined) {
        if (typeof icon !== 'string' || icon.length > SUB_WEBVIEW_MINI_APP_ICON_MAX) return null;
        if (!/^https:\/\//i.test(icon)) return null;
    }
    if ([mine, detail, favorite].some(flag => flag !== undefined && typeof flag !== 'boolean')) return null;
    return {
        name: name.trim(),
        ...(icon ? { icon } : {}),
        ...(mine ? { mine: true } : {}),
        ...(detail ? { detail: true } : {}),
        ...(typeof favorite === 'boolean' ? { favorite } : {}),
    };
};

let sequence = 0;
const defaultViewId = () => `sub-${Date.now().toString(36)}-${++sequence}`;

export class SubWebViewService implements ISubWebViewService {
    private view: SubWebViewEntry | null = null;
    private favorite: boolean | undefined;
    private readonly listeners = new Set<(event: SubWebViewEvent) => void>();

    constructor(
        private readonly logger: SubWebViewLogger,
        private readonly nextViewId: () => string = defaultViewId
    ) {}

    current(): SubWebViewEntry | null {
        return this.view;
    }

    open(request: {
        url: unknown;
        title?: unknown;
        params?: unknown;
        appId?: unknown;
        miniApp?: unknown;
    }): SubWebViewOpenResult {
        const { url, title, params, appId } = request;
        const miniApp = request.miniApp === undefined ? undefined : miniAppOf(request.miniApp);
        if (miniApp === null) return { ok: false, code: 'INVALID' };
        if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return { ok: false, code: 'INVALID' };
        if (title !== undefined && typeof title !== 'string') return { ok: false, code: 'INVALID' };
        if (params !== undefined && !isSubWebViewParams(params)) return { ok: false, code: 'INVALID' };
        if (appId !== undefined && !isSubWebViewAppId(appId)) return { ok: false, code: 'INVALID' };
        const trust = subWebViewTrustOf(url);
        if (!trust) {
            this.logger.warn('WEBVIEW', '[sub] open refused: not a url a sub WebView opens', { url });
            return { ok: false, code: 'NOT_ALLOWED' };
        }
        if (this.view) return { ok: false, code: 'ALREADY_OPEN' };

        const view: SubWebViewEntry = {
            viewId: this.nextViewId(),
            url,
            ...(title ? { title } : {}),
            params: params ?? {},
            ...(appId ? { appId } : {}),
            ...(miniApp ? { miniApp } : {}),
            trust,
        };
        this.view = view;
        this.emit({ type: 'opened', view });
        return { ok: true, view };
    }

    close(
        viewId: unknown,
        reason: SubWebViewCloseReason,
        result?: unknown,
        action?: SubWebViewMenuAction
    ): SubWebViewCloseResult {
        if (typeof viewId !== 'string' || !viewId) return { ok: false, code: 'INVALID' };
        if (!fitsSubWebViewData(result)) return { ok: false, code: 'INVALID' };
        if (this.view?.viewId !== viewId) return { ok: false, code: 'NOT_OPEN' };
        const { favorite } = this;
        const favoriteChanged = favorite !== undefined && favorite !== this.view.miniApp?.favorite;
        this.view = null;
        this.favorite = undefined;
        this.emit({
            type: 'closed',
            viewId,
            reason,
            notifyHost: true,
            ...(result !== undefined ? { result } : {}),
            ...(action ? { action } : {}),
            ...(favoriteChanged ? { favorite } : {}),
        });
        return { ok: true };
    }

    setFavorite(viewId: string, favorite: boolean): void {
        if (this.view?.viewId !== viewId || this.view.miniApp?.favorite === undefined) return;
        this.favorite = favorite;
    }

    resetForNewHost(): void {
        if (!this.view) return;
        const { viewId } = this.view;
        this.view = null;
        this.favorite = undefined;
        this.emit({ type: 'closed', viewId, reason: 'host', notifyHost: false });
    }

    subscribe(listener: (event: SubWebViewEvent) => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    private emit(event: SubWebViewEvent): void {
        for (const listener of this.listeners) {
            try {
                listener(event);
            } catch (e) {
                this.logger.error('WEBVIEW', '[sub] listener threw', e);
            }
        }
    }
}
