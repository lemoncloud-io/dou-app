import type { PickedShellAttachment, RefusedAttachment } from './media';
import type { HostKind } from './ports';

export type ShareIntake = {
    items: PickedShellAttachment[];
    refused: RefusedAttachment[];
    text?: string;
};

export type ShareDestinationKind = 'self' | 'dm' | 'group';

export type ShareDestinationRow = {
    id: string;
    cid: string;
    kind: ShareDestinationKind;
    title: string;
    avatarUrl?: string;
};

export type ShareDestinationsSnapshot = {
    version: 1;
    cid: string;
    siteId: string;
    placeName: string;
    savedAt: number;
    rooms: ShareDestinationRow[];
};

export type UrlMetadata = {
    success: boolean;
    url: string;
    title?: string;
    description?: string;
    imageUrl?: string;
    siteName?: string;
};

export type ContactEmailAddress = {
    label: string;
    email: string;
};

export type ContactPhoneNumber = {
    label: string;
    number: string;
};

export type ContactPostalAddress = {
    label: string;
    formattedAddress: string;
    street: string;
    pobox: string;
    neighborhood: string;
    city: string;
    region: string;
    state: string;
    postCode: string;
    country: string;
};

export type ContactBirthday = {
    day: number;
    month: number;
    year?: number;
};

export type ContactMessagingAddress = {
    username: string;
    service: string;
};

export type ContactUrlAddress = {
    label: string;
    url: string;
};

export type Contact = {
    recordID: string;
    backTitle: string;
    company: string | null;
    emailAddresses: ContactEmailAddress[];
    displayName: string;
    familyName: string;
    givenName: string;
    middleName: string;
    jobTitle: string;
    phoneNumbers: ContactPhoneNumber[];
    hasThumbnail: boolean;
    thumbnailPath: string;
    isStarred: boolean;
    postalAddresses: ContactPostalAddress[];
    prefix: string;
    suffix: string;
    department: string;
    birthday?: ContactBirthday;
    imAddresses: ContactMessagingAddress[];
    urlAddresses: ContactUrlAddress[];
    note: string;
};

export type ContactsPermission = 'granted' | 'denied';

export type ContactsReadout = {
    contacts: Contact[];
    permission?: ContactsPermission;
};

export type SmsResult = {
    success: boolean;
};

export type SubWebViewOpenScope = 'reviewed' | 'anyHttps';

export type SubWebViewParams = { [key: string]: unknown };

export type SubWebViewCloseReason = 'user' | 'host' | 'system' | 'page';

export type SubWebViewMiniApp = {
    name: string;
    icon?: string;
    mine?: boolean;
    detail?: boolean;
    favorite?: boolean;
};

export type SubWebViewMenuAction = 'edit' | 'delete' | 'detail';

export type SubWebViewClosed = {
    viewId: string;
    reason: SubWebViewCloseReason;
    result?: unknown;
    action?: SubWebViewMenuAction;
    favorite?: boolean;
};

export type ClipboardImage = {
    readonly type: string;
    readonly size: number;
};

export interface ImageClipboard {
    write(png: ClipboardImage): Promise<void>;
}

export interface LinksPort {
    readonly kind: HostKind;
    openUrl(url: string): void;
    copyText(text: string): Promise<boolean>;
    readonly imageClipboard: ImageClipboard | null;
    readonly shareSheet: ShareSheet | null;
    readonly shareIntake: ShareIntakeSource | null;
    readonly contacts: ContactsBook | null;
    readonly sms: SmsComposer | null;
    readonly linkPreview: LinkPreviewReader | null;
    readonly subWebView: SubWebViewOpener | null;
}

export interface ShareSheet {
    open(url: string): void;
}

export interface ShareIntakeSource {
    fetch(id: string): Promise<ShareIntake>;
    release(id: string, options: { discard: boolean }): Promise<void>;
    saveDestinations(snapshot: ShareDestinationsSnapshot | null): Promise<void>;
}

export interface ContactsBook {
    read(): Promise<ContactsReadout>;
}

export interface SmsComposer {
    compose(phoneNumbers: string | string[], message: string): Promise<SmsResult | undefined>;
}

export interface LinkPreviewReader {
    fetch(url: string): Promise<UrlMetadata>;
}

export interface SubWebViewOpener {
    openScope(): Promise<SubWebViewOpenScope | null>;
    open(
        url: string,
        options?: { title?: string; params?: SubWebViewParams; appId?: string; miniApp?: SubWebViewMiniApp }
    ): Promise<string>;
    onClosed(listener: (closed: SubWebViewClosed) => void): () => void;
}
