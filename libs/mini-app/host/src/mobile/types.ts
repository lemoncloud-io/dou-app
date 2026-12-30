import type {
    SubWebViewCloseReason,
    SubWebViewErrorCode,
    SubWebViewMenuAction,
    SubWebViewMiniApp,
} from '@chatic/bridge-messages';
import type { SubWebViewTrust } from '@chatic/mini-app-protocol';

export interface SubWebViewEntry {
    viewId: string;
    url: string;
    title?: string;
    params: Record<string, unknown>;
    appId?: string;
    miniApp?: SubWebViewMiniApp;
    trust: SubWebViewTrust;
}

export type SubWebViewOpenResult = { ok: true; view: SubWebViewEntry } | { ok: false; code: SubWebViewErrorCode };

export type SubWebViewCloseResult = { ok: true } | { ok: false; code: SubWebViewErrorCode };

export type SubWebViewEvent =
    | { type: 'opened'; view: SubWebViewEntry }
    | {
          type: 'closed';
          viewId: string;
          reason: SubWebViewCloseReason;
          notifyHost: boolean;
          result?: unknown;
          action?: SubWebViewMenuAction;
          favorite?: boolean;
      };

export interface ISubWebViewService {
    current(): SubWebViewEntry | null;
    open(request: {
        url: unknown;
        title?: unknown;
        params?: unknown;
        appId?: unknown;
        miniApp?: unknown;
    }): SubWebViewOpenResult;
    close(
        viewId: unknown,
        reason: SubWebViewCloseReason,
        result?: unknown,
        action?: SubWebViewMenuAction
    ): SubWebViewCloseResult;
    setFavorite(viewId: string, favorite: boolean): void;
    resetForNewHost(): void;
    subscribe(listener: (event: SubWebViewEvent) => void): () => void;
}

export interface SubWebViewLogger {
    warn(tag: string, message: string, data?: unknown): void;
    error(tag: string, message: string, error?: unknown): void;
}
