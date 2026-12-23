import type { PutPort, ShellFilePutPort } from '../upload';

import type { HostKind, ShellOrBrowser } from './ports';

export type SavedFile =
    | {
          saved: true;
          location: string;
      }
    | { saved: false };

export type VideoFrameRequest = {
    url: string;
    atMs: number;
    maxEdge: number;
};

export type VideoFrame = {
    base64: string;
    contentType: 'image/jpeg';
    width: number;
    height: number;
};

export type FileShareOutcome = {
    completed: boolean | null;
    activityType?: string;
};

export type PhotoLibrarySave = {
    mimeType: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' | 'video/mp4';
};

export interface FilesPort {
    readonly kind: HostKind;
    readonly put: PutPort;
    readonly transfers: AppFileTransfers | null;
}

export type FilesMethod = ShellOrBrowser;

export interface AppFileTransfers {
    readonly putShellFile: ShellFilePutPort;
    syncUploads(): Promise<void>;
    openFile(uri: string): Promise<void>;
    saveFile(uri: string, name: string): Promise<SavedFile | undefined>;
    readVideoFrame(request: VideoFrameRequest): Promise<VideoFrame>;
    shareFile(uri: string, title?: string): Promise<FileShareOutcome | undefined>;
    saveToPhotoLibrary(uri: string): Promise<PhotoLibrarySave | undefined>;
}
