import type {
    AckAppEventPayload,
    ChangeAppIconPayload,
    CopyToClipboardPayload,
    CreateDummyFilePayload,
    DismissResumeOverlayPayload,
    FetchAppIconListPayload,
    FetchAppIconPayload,
    FirstScreenReadyPayload,
    GetContactsPayload,
    GetPermissionStatusPayload,
    OpenCameraPayload,
    OpenDocumentPayload,
    OpenPhotoLibraryPayload,
    OpenSettingsPayload,
    OpenShareSheetPayload,
    OpenURLPayload,
    PingPayload,
    RequestPermissionPayload,
    SendSmsPayload,
    SetCanGoBackPayload,
    TriggerHapticPayload,
    WebAppReadyPayload,
} from '../model';

export type SystemWebMessagePayloadMap = {
    SetCanGoBack: SetCanGoBackPayload;
    OpenSettings: OpenSettingsPayload;
    CreateDummyFile: CreateDummyFilePayload;
    OpenShareSheet: OpenShareSheetPayload;
    GetContacts: GetContactsPayload;
    OpenDocument: OpenDocumentPayload;
    OpenCamera: OpenCameraPayload;
    OpenPhotoLibrary: OpenPhotoLibraryPayload;
    RequestPermission: RequestPermissionPayload;
    GetPermissionStatus: GetPermissionStatusPayload;
    OpenURL: OpenURLPayload;
    SendSms: SendSmsPayload;
    FetchAppIcon: FetchAppIconPayload;
    FetchAppIconList: FetchAppIconListPayload;
    ChangeAppIcon: ChangeAppIconPayload;
    WebAppReady: WebAppReadyPayload;
    AckAppEvent: AckAppEventPayload;
    Ping: PingPayload;
    CopyToClipboard: CopyToClipboardPayload;
    TriggerHaptic: TriggerHapticPayload;
    DismissResumeOverlay: DismissResumeOverlayPayload;
    FirstScreenReady: FirstScreenReadyPayload;
};
