import type {
    AppIconOption,
    Contact,
    ContactBirthday,
    ContactEmailAddress,
    ContactMessagingAddress,
    ContactPhoneNumber,
    ContactPostalAddress,
    ContactsPermission,
    ContactsReadout,
    ContactUrlAddress,
    DevicePermissionKind,
    DevicePermissionStatus,
    PermissionStatus,
    SettingsTarget,
    SmsResult,
} from '@chatic/ports';

import type { ShareAction } from 'react-native';

import type { CacheDomainVersions } from './cache';
import type { HandedOverPerfTrace } from './perf';
import type { SubWebViewContext, SubWebViewOpenScope } from './sub-webview';

export type MediaAsset = {
    uri?: string;
    fileName?: string;
    type?: string;
    width?: number;
    height?: number;
    fileSize?: number;
    base64?: string;
};

export type DocumentInfo = {
    uri: string;
    name?: string | null;
    type?: string | null;
    size?: number | null;
    base64?: string;
};

export type ContactInfo = Contact;

export type EmailAddress = ContactEmailAddress;

export type PhoneNumber = ContactPhoneNumber;

export type PostalAddress = ContactPostalAddress;

export type Birthday = ContactBirthday;

export type InstantMessageAddress = ContactMessagingAddress;

export type UrlAddress = ContactUrlAddress;

export type AppPermissionType = DevicePermissionKind;

export type { DevicePermissionStatus, PermissionStatus, SettingsTarget };

export type AppBackgroundStatus = 'active' | 'background' | 'inactive';

export type { AppIconOption };

export type OpenShareSheetPayload = {
    title?: string;
    message?: string;
    url?: string;
    type?: string;
    subject?: string;
};

export type OpenDocumentPayload = {
    allowMultiSelection?: boolean;
    type?: string[];
    includeBase64?: boolean;
};

export type OpenCameraPayload = {
    mediaType?: 'photo' | 'video' | 'mixed';
    quality?: 0 | 0.1 | 0.2 | 0.3 | 0.4 | 0.5 | 0.6 | 0.7 | 0.8 | 0.9 | 1;
    maxWidth?: number;
    maxHeight?: number;
    includeBase64?: boolean;
    cameraType?: 'back' | 'front';
};

export type OpenPhotoLibraryPayload = {
    selectionLimit?: number;
    mediaType?: 'photo' | 'video' | 'mixed';
    maxWidth?: number;
    maxHeight?: number;
    quality?: 0 | 0.1 | 0.2 | 0.3 | 0.4 | 0.5 | 0.6 | 0.7 | 0.8 | 0.9 | 1;
    includeBase64?: boolean;
};

export type OpenURLPayload = {
    url: string;
};

export type RequestPermissionPayload = {
    permission: AppPermissionType;
};

export type GetPermissionStatusPayload = {
    permission: AppPermissionType;
};

export type SetCanGoBackPayload = {
    canGoBack: boolean;
    includesHistory?: boolean;
};

export type ScrollDataPayload = {
    url: string;
    scrollPercentage: number;
};

export type ChangeAppIconPayload = {
    iconName?: string | null;
};

export type OpenSettingsPayload = {
    target?: SettingsTarget;
};

export type WebAppReadyPayload = {
    webVersion?: string;
    protocolVersion?: string;
    supportedWebMessages?: string[];
    holdsBootSplash?: boolean;
    ackedAppEvents?: string[];
};

export type OnOpenShareSheetPayload = ShareAction;

export type OnOpenDocumentPayload = {
    documents: DocumentInfo[];
};

export type { ContactsPermission };

export type OnGetContactsPayload = ContactsReadout;

export type OnOpenCameraPayload = {
    assets: MediaAsset[];
};

export type OnOpenPhotoLibraryPayload = {
    assets: MediaAsset[];
};

export type OnRequestPermissionPayload = {
    permission: AppPermissionType;
    status: PermissionStatus;
};

export type OnGetPermissionStatusPayload = {
    permission: AppPermissionType;
    status: DevicePermissionStatus;
};

export type OnBackgroundStatusChangedPayload = {
    status: AppBackgroundStatus;
    isBackground: boolean;
    isForeground: boolean;
};

export type OnFetchAppIconPayload = {
    iconName: string;
    supported: boolean;
    error?: string;
};

export type OnFetchAppIconListPayload = {
    availableIcons: AppIconOption[];
};

export type OnChangeAppIconPayload = {
    success: boolean;
    requestedIconName?: string | null;
    iconName?: string;
    supported?: boolean;
    error?: string;
};

export type PingPayload = {
    payload: string;
};
export type PongPayload = {
    payload: string;
};

export type SendSmsPayload = {
    phoneNumbers: string | string[];
    message: string;
};

export type OnSendSmsPayload = SmsResult;

export type OnSetCanGoBackPayload = {};

export type OnOpenSettingsPayload = {};

export type OnWebAppReadyPayload = {
    appVersion?: string;
    protocolVersion: string;
    supportedWebMessages: string[];
    supportedAppMessages: string[];
    cacheSchemaVersion?: number;
    supportedCacheTypes?: string[];
    cacheDomainVersions?: CacheDomainVersions;
    capabilities?: Record<string, boolean | string | number>;
    subWebView?: SubWebViewContext;
    subWebViewOpenScope?: SubWebViewOpenScope;
};

export type OnBackPressedPayload = {};

export type OnOpenURLPayload = {};

export type AckAppEventPayload = {
    ackId: string;
};

export type OnAckAppEventPayload = {};

export type OnNavigatePayload = {
    path: string;
    replace?: boolean;
    perfTrace?: HandedOverPerfTrace;
};

export type DismissResumeOverlayPayload = {};

export type OnDismissResumeOverlayPayload = {};

export type FirstScreenReadyPayload = {};

export type OnFirstScreenReadyPayload = {};
