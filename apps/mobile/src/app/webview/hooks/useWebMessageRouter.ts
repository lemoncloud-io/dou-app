import { useEffect, useRef } from 'react';
import {
    useAppIconHandler,
    useAppUpdateHandler,
    useConfigKvHandler,
    useCrudCacheHandler,
    useClipboardHandler,
    useHapticHandler,
    useBootSplashHandler,
    useDeviceHandler,
    useSmsHandler,
    useFcmHandler,
    useLogStoreHandler,
    useLogHandler,
    useOAuthHandler,
    usePendingReportHandler,
    usePermissionHandler,
    usePreferenceCacheHandler,
    useSearchCacheHandler,
    useSubscriptionIapHandler,
    useFileTransferHandler,
    useMediaExportHandler,
    useAttachmentPickerHandler,
    useAudioRecordingHandler,
    useShareIntakeHandler,
    usePhotoLibraryHandler,
    useTestRecordHandler,
    useResumeOverlay,
    useCustomZipHandler,
    useNativeStorageHandler,
    useSecureStorageHandler,
    useRuntimeBridgeHandler,
    useSessionOwnerHandler,
    usePerfHandler,
    useUnfurlHandler,
    useSubWebViewHandler,
} from './index';

import type { WebMessageData, WebMessageType } from '@chatic/bridge-messages';
import { useAppStateHandler } from './useAppStateHandler';
import type { IAppBridgeHost } from '@chatic/bridge-host';

export interface UseWebMessageRouterProps {
    bridge: IAppBridgeHost;
}

export const useWebMessageRouter = ({ bridge }: UseWebMessageRouterProps) => {
    const { showResumeOverlay, dismissOverlay, coverReload } = useResumeOverlay();

    const { handleDismissResumeOverlay } = useAppStateHandler(bridge, dismissOverlay);
    const {
        fetchFcmToken,
        handleDeleteFcmToken,
        handleFetchBadgeCount,
        handleFetchBadgeBase,
        handleSetBadgeCount,
        handleClearRoomNotifications,
        handleFetchPushMarks,
    } = useFcmHandler(bridge);
    const {
        fetchProducts,
        fetchCurrentPurchases,
        handlePurchaseSubscription,
        handleFinishPurchase,
        handleOpenSubscriptionManagement,
        isIapLoading,
    } = useSubscriptionIapHandler(bridge);

    const {
        handleFetchAllCache,
        handleFetchCache,
        handleFetchLastChats,
        handleFetchManyCache,
        handleSaveCache,
        handleSaveAllCache,
        handleDeleteCache,
        handleDeleteAllCache,
        handleClearCache,
        handleClearCacheByChannel,
        handleFetchChatMediaCache,
        handleCountChatMediaCache,
        handleSaveChatMediaCache,
    } = useCrudCacheHandler();

    const { handleFetchPreference, handleSavePreference, handleDeletePreference } = usePreferenceCacheHandler();
    const { handleSaveConfigValue, handleClearConfigValue } = useConfigKvHandler();
    const { handleSendLog } = useLogHandler();
    const { handleFetchLogUploadQueue, handleAckLogUploadQueue, handleClearLogUploadQueue } = useLogStoreHandler();
    const { handleFetchPendingReports, handleAckPendingReports } = usePendingReportHandler();

    const { handleSearchGlobalCache } = useSearchCacheHandler();

    const {
        handleOpenSettings,
        handleOpenShareSheet,
        handleOpenDocument,
        handleGetContacts,
        handleOpenCamera,
        handleOpenPhotoLibrary,
        handleOpenURL,
        handleCreateDummyFile,
    } = useDeviceHandler();

    const { handleSendSms } = useSmsHandler();

    const {
        handleStartFileTransfer,
        handleCancelFileTransfer,
        handleListFileTransfers,
        handleAckFileTransfers,
        handleWriteTempFile,
    } = useFileTransferHandler(bridge);
    const { canOpenFile, canSaveFile, handleSaveToPhotoLibrary, handleShareFile, handleOpenFile, handleSaveFile } =
        useMediaExportHandler();

    const {
        isAvailable: isAttachmentPickerAvailable,
        canReadVideoFrame,
        handlePickAttachments,
        handlePrepareVideo,
        handleReadAttachment,
        handleReadVideoFrame,
    } = useAttachmentPickerHandler();

    const {
        isAvailable: isAudioRecorderAvailable,
        handleStartAudioRecording,
        handleStopAudioRecording,
    } = useAudioRecordingHandler(bridge);

    const {
        isAvailable: isShareIntakeAvailable,
        canSaveDestinations: canSaveShareDestinations,
        handleFetchShareIntake,
        handleReleaseShareIntake,
        handleSaveShareDestinations,
    } = useShareIntakeHandler();

    const {
        isAvailable: isPhotoLibraryAvailable,
        canKeepVideo,
        handleListPhotoAlbums,
        handleListPhotos,
        handleReadPhoto,
        handleManagePhotoSelection,
        handleKeepLibraryVideo,
    } = usePhotoLibraryHandler();

    const { handleGetPermissionStatus, handleRequestPermission } = usePermissionHandler();
    const { handleOAuthLogin, handleOAuthLogout } = useOAuthHandler();
    const { handleCheckAppUpdate, handleOpenStore } = useAppUpdateHandler();
    const { handleFetchAppIcon, handleFetchAppIconList, handleChangeAppIcon } = useAppIconHandler();
    const { handleCopyToClipboard } = useClipboardHandler();
    const { handleTriggerHaptic } = useHapticHandler();
    const { handleFirstScreenReady } = useBootSplashHandler();
    const {
        handleSendBootMetrics,
        handleSetDebugMode,
        handleFetchBootRecords,
        handleClearBootRecords,
        handleStartPerfTrace,
        handleStopPerfTrace,
    } = usePerfHandler();
    const { handleApplyCustomZip, handleDisableCustomZip, handleFetchCustomZipStatus } = useCustomZipHandler();
    const { handleFetchUrlMetadata } = useUnfurlHandler();
    const { handleFetchNativeStorageSummary, handleClearNativeCache } = useNativeStorageHandler();
    const { handleStorageGet, handleStorageSave, handleStorageClear } = useSecureStorageHandler();
    useRuntimeBridgeHandler(bridge);
    useSessionOwnerHandler(bridge);
    const { handleOpenSubWebView, handleCloseSubWebView } = useSubWebViewHandler(bridge);

    const {
        handleFetchTestRecord,
        handleFetchAllTestRecords,
        handleSaveTestRecord,
        handleSaveAllTestRecords,
        handleClearTestRecords,
    } = useTestRecordHandler();

    const handlersRef = useRef({
        fetchFcmToken,
        handleDeleteFcmToken,
        handleFetchBadgeCount,
        handleFetchBadgeBase,
        handleSetBadgeCount,
        handleClearRoomNotifications,
        handleFetchPushMarks,
        handleDismissResumeOverlay,
        handleFirstScreenReady,
        fetchProducts,
        fetchCurrentPurchases,
        handlePurchaseSubscription,
        handleFinishPurchase,
        handleOpenSubscriptionManagement,
        handleFetchCache,
        handleFetchAllCache,
        handleFetchLastChats,
        handleFetchManyCache,
        handleSaveCache,
        handleSaveAllCache,
        handleDeleteCache,
        handleDeleteAllCache,
        handleSearchGlobalCache,
        handleClearCache,
        handleClearCacheByChannel,
        handleFetchChatMediaCache,
        handleCountChatMediaCache,
        handleSaveChatMediaCache,
        handleFetchPreference,
        handleSavePreference,
        handleDeletePreference,
        handleSaveConfigValue,
        handleClearConfigValue,
        handleSendLog,
        handleFetchLogUploadQueue,
        handleAckLogUploadQueue,
        handleClearLogUploadQueue,
        handleFetchPendingReports,
        handleAckPendingReports,
        handleOpenSettings,
        handleOpenShareSheet,
        handleOpenDocument,
        handleGetContacts,
        handleOpenCamera,
        handleOpenPhotoLibrary,
        handleGetPermissionStatus,
        handleRequestPermission,
        handleOAuthLogin,
        handleOAuthLogout,
        handleCheckAppUpdate,
        handleOpenStore,
        handleOpenURL,
        handleSendSms,
        handleCreateDummyFile,
        handleFetchAppIcon,
        handleFetchAppIconList,
        handleChangeAppIcon,
        handleCopyToClipboard,
        handleTriggerHaptic,
        handleSendBootMetrics,
        handleSetDebugMode,
        handleFetchBootRecords,
        handleClearBootRecords,
        handleStartPerfTrace,
        handleStopPerfTrace,
        handleApplyCustomZip,
        handleDisableCustomZip,
        handleFetchCustomZipStatus,
        handleFetchNativeStorageSummary,
        handleClearNativeCache,
        handleStorageGet,
        handleStorageSave,
        handleStorageClear,
        handleStartFileTransfer,
        handleCancelFileTransfer,
        handleListFileTransfers,
        handleAckFileTransfers,
        handleWriteTempFile,
        handleSaveToPhotoLibrary,
        handleShareFile,
        handleOpenFile,
        handleSaveFile,
        handlePickAttachments,
        handlePrepareVideo,
        handleReadAttachment,
        handleReadVideoFrame,
        handleStartAudioRecording,
        handleStopAudioRecording,
        handleFetchShareIntake,
        handleReleaseShareIntake,
        handleSaveShareDestinations,
        handleListPhotoAlbums,
        handleListPhotos,
        handleReadPhoto,
        handleManagePhotoSelection,
        handleKeepLibraryVideo,
        handleFetchTestRecord,
        handleFetchAllTestRecords,
        handleSaveTestRecord,
        handleSaveAllTestRecords,
        handleClearTestRecords,
        handleFetchUrlMetadata,
        handleOpenSubWebView,
        handleCloseSubWebView,
    });

    useEffect(() => {
        handlersRef.current = {
            fetchFcmToken,
            handleDeleteFcmToken,
            handleFetchBadgeCount,
            handleFetchBadgeBase,
            handleSetBadgeCount,
            handleClearRoomNotifications,
            handleFetchPushMarks,
            handleDismissResumeOverlay,
            handleFirstScreenReady,
            fetchProducts,
            fetchCurrentPurchases,
            handlePurchaseSubscription,
            handleFinishPurchase,
            handleOpenSubscriptionManagement,
            handleFetchCache,
            handleFetchAllCache,
            handleFetchLastChats,
            handleFetchManyCache,
            handleSaveCache,
            handleSaveAllCache,
            handleDeleteCache,
            handleDeleteAllCache,
            handleSearchGlobalCache,
            handleClearCache,
            handleClearCacheByChannel,
            handleFetchChatMediaCache,
            handleCountChatMediaCache,
            handleSaveChatMediaCache,
            handleFetchPreference,
            handleSavePreference,
            handleDeletePreference,
            handleSaveConfigValue,
            handleClearConfigValue,
            handleSendLog,
            handleFetchLogUploadQueue,
            handleAckLogUploadQueue,
            handleClearLogUploadQueue,
            handleFetchPendingReports,
            handleAckPendingReports,
            handleOpenSettings,
            handleOpenShareSheet,
            handleOpenDocument,
            handleGetContacts,
            handleOpenCamera,
            handleOpenPhotoLibrary,
            handleGetPermissionStatus,
            handleRequestPermission,
            handleOAuthLogin,
            handleOAuthLogout,
            handleCheckAppUpdate,
            handleOpenStore,
            handleOpenURL,
            handleSendSms,
            handleCreateDummyFile,
            handleFetchAppIcon,
            handleFetchAppIconList,
            handleChangeAppIcon,
            handleCopyToClipboard,
            handleTriggerHaptic,
            handleSendBootMetrics,
            handleSetDebugMode,
            handleFetchBootRecords,
            handleClearBootRecords,
            handleStartPerfTrace,
            handleStopPerfTrace,
            handleApplyCustomZip,
            handleDisableCustomZip,
            handleFetchCustomZipStatus,
            handleFetchNativeStorageSummary,
            handleClearNativeCache,
            handleStorageGet,
            handleStorageSave,
            handleStorageClear,
            handleFetchTestRecord,
            handleFetchAllTestRecords,
            handleSaveTestRecord,
            handleSaveAllTestRecords,
            handleClearTestRecords,
            handleStartFileTransfer,
            handleCancelFileTransfer,
            handleListFileTransfers,
            handleAckFileTransfers,
            handleWriteTempFile,
            handleSaveToPhotoLibrary,
            handleShareFile,
            handleOpenFile,
            handleSaveFile,
            handlePickAttachments,
            handlePrepareVideo,
            handleReadAttachment,
            handleReadVideoFrame,
            handleStartAudioRecording,
            handleStopAudioRecording,
            handleFetchShareIntake,
            handleReleaseShareIntake,
            handleSaveShareDestinations,
            handleListPhotoAlbums,
            handleListPhotos,
            handleReadPhoto,
            handleManagePhotoSelection,
            handleKeepLibraryVideo,
            handleFetchUrlMetadata,
            handleOpenSubWebView,
            handleCloseSubWebView,
        };
    });

    useEffect(() => {
        const handlerMap: {
            [K in WebMessageType]?: (message: WebMessageData<K>) => any;
        } = {
            FetchFcmToken: message => handlersRef.current.fetchFcmToken(message),
            DeleteFcmToken: message => handlersRef.current.handleDeleteFcmToken(message),
            FetchBadgeCount: message => handlersRef.current.handleFetchBadgeCount(message),
            FetchBadgeBase: message => handlersRef.current.handleFetchBadgeBase(message),
            SetBadgeCount: message => handlersRef.current.handleSetBadgeCount(message),
            ClearRoomNotifications: message => handlersRef.current.handleClearRoomNotifications(message),
            FetchPushMarks: message => handlersRef.current.handleFetchPushMarks(message),
            FetchProducts: message => handlersRef.current.fetchProducts(message),
            FetchCurrentPurchases: message => handlersRef.current.fetchCurrentPurchases(message),
            Purchase: message => handlersRef.current.handlePurchaseSubscription(message),
            FinishPurchaseTransaction: message => handlersRef.current.handleFinishPurchase(message),
            OpenSubscriptionManagement: message => handlersRef.current.handleOpenSubscriptionManagement(message),
            FetchCacheData: message => handlersRef.current.handleFetchCache(message),
            FetchAllCacheData: message => handlersRef.current.handleFetchAllCache(message),
            FetchLastChatsData: message => handlersRef.current.handleFetchLastChats(message),
            FetchManyCacheData: message => handlersRef.current.handleFetchManyCache(message),
            SaveCacheData: message => handlersRef.current.handleSaveCache(message),
            SaveAllCacheData: message => handlersRef.current.handleSaveAllCache(message),
            DeleteCacheData: message => handlersRef.current.handleDeleteCache(message),
            DeleteAllCacheData: message => handlersRef.current.handleDeleteAllCache(message),
            SearchGlobalCacheData: message => handlersRef.current.handleSearchGlobalCache(message),
            ClearCacheData: message => handlersRef.current.handleClearCache(message),
            ClearCacheDataByChannel: message => handlersRef.current.handleClearCacheByChannel(message),
            FetchChatMediaCacheData: message => handlersRef.current.handleFetchChatMediaCache(message),
            CountChatMediaCacheData: message => handlersRef.current.handleCountChatMediaCache(message),
            SaveChatMediaCacheData: message => handlersRef.current.handleSaveChatMediaCache(message),
            FetchTestRecord: message => handlersRef.current.handleFetchTestRecord(message),
            FetchAllTestRecords: message => handlersRef.current.handleFetchAllTestRecords(message),
            SaveTestRecord: message => handlersRef.current.handleSaveTestRecord(message),
            SaveAllTestRecords: message => handlersRef.current.handleSaveAllTestRecords(message),
            ClearTestRecords: message => handlersRef.current.handleClearTestRecords(message),
            FetchPreference: message => handlersRef.current.handleFetchPreference(message),
            SavePreference: message => handlersRef.current.handleSavePreference(message),
            DeletePreference: message => handlersRef.current.handleDeletePreference(message),
            SaveConfigValue: message => handlersRef.current.handleSaveConfigValue(message),
            ClearConfigValue: message => handlersRef.current.handleClearConfigValue(message),
            SendLog: message => handlersRef.current.handleSendLog(message),
            FetchLogUploadQueue: message => handlersRef.current.handleFetchLogUploadQueue(message),
            AckLogUploadQueue: message => handlersRef.current.handleAckLogUploadQueue(message),
            ClearLogUploadQueue: message => handlersRef.current.handleClearLogUploadQueue(message),
            FetchPendingReports: message => handlersRef.current.handleFetchPendingReports(message),
            AckPendingReports: message => handlersRef.current.handleAckPendingReports(message),
            OpenSettings: message => handlersRef.current.handleOpenSettings(message),
            OpenShareSheet: message => handlersRef.current.handleOpenShareSheet(message),
            OpenDocument: message => handlersRef.current.handleOpenDocument(message),
            GetContacts: message => handlersRef.current.handleGetContacts(message),
            OpenCamera: message => handlersRef.current.handleOpenCamera(message),
            OpenPhotoLibrary: message => handlersRef.current.handleOpenPhotoLibrary(message),
            GetPermissionStatus: message => handlersRef.current.handleGetPermissionStatus(message),
            RequestPermission: message => handlersRef.current.handleRequestPermission(message),
            OAuthLogin: message => handlersRef.current.handleOAuthLogin(message),
            OAuthLogout: message => handlersRef.current.handleOAuthLogout(message),
            CheckAppUpdate: message => handlersRef.current.handleCheckAppUpdate(message),
            OpenStore: message => handlersRef.current.handleOpenStore(message),
            OpenURL: message => handlersRef.current.handleOpenURL(message),
            SendSms: message => handlersRef.current.handleSendSms(message),
            FetchAppIcon: message => handlersRef.current.handleFetchAppIcon(message),
            FetchAppIconList: message => handlersRef.current.handleFetchAppIconList(message),
            ChangeAppIcon: message => handlersRef.current.handleChangeAppIcon(message),
            CopyToClipboard: message => handlersRef.current.handleCopyToClipboard(message),
            TriggerHaptic: message => handlersRef.current.handleTriggerHaptic(message),
            StartFileTransfer: message => handlersRef.current.handleStartFileTransfer(message),
            CancelFileTransfer: message => handlersRef.current.handleCancelFileTransfer(message),
            ListFileTransfers: () => handlersRef.current.handleListFileTransfers(),
            AckFileTransfers: message => handlersRef.current.handleAckFileTransfers(message),
            WriteTempFile: message => handlersRef.current.handleWriteTempFile(message),
            SaveToPhotoLibrary: message => handlersRef.current.handleSaveToPhotoLibrary(message),
            ShareFile: message => handlersRef.current.handleShareFile(message),
            CreateDummyFile: message => handlersRef.current.handleCreateDummyFile(message),
            DismissResumeOverlay: message => handlersRef.current.handleDismissResumeOverlay(message),
            FirstScreenReady: message => handlersRef.current.handleFirstScreenReady(message),
            SendBootMetrics: message => handlersRef.current.handleSendBootMetrics(message),
            FetchBootRecords: message => handlersRef.current.handleFetchBootRecords(message),
            ClearBootRecords: message => handlersRef.current.handleClearBootRecords(message),
            StartPerfTrace: message => handlersRef.current.handleStartPerfTrace(message),
            StopPerfTrace: message => handlersRef.current.handleStopPerfTrace(message),
            ApplyCustomZip: message => handlersRef.current.handleApplyCustomZip(message),
            DisableCustomZip: message => handlersRef.current.handleDisableCustomZip(message),
            FetchCustomZipStatus: message => handlersRef.current.handleFetchCustomZipStatus(message),
            FetchNativeStorageSummary: message => handlersRef.current.handleFetchNativeStorageSummary(message),
            ClearNativeCache: message => handlersRef.current.handleClearNativeCache(message),
            StorageGet: message => handlersRef.current.handleStorageGet(message),
            StorageSave: message => handlersRef.current.handleStorageSave(message),
            StorageClear: message => handlersRef.current.handleStorageClear(message),
            SetDebugMode: message => handlersRef.current.handleSetDebugMode(message),
            FetchUrlMetadata: message => handlersRef.current.handleFetchUrlMetadata(message),
            OpenSubWebView: message => handlersRef.current.handleOpenSubWebView(message),
            CloseSubWebView: message => handlersRef.current.handleCloseSubWebView(message),
            ...(isPhotoLibraryAvailable && {
                ListPhotoAlbums: message => handlersRef.current.handleListPhotoAlbums(message),
                ListPhotos: message => handlersRef.current.handleListPhotos(message),
                ReadPhoto: message => handlersRef.current.handleReadPhoto(message),
                ManagePhotoSelection: () => handlersRef.current.handleManagePhotoSelection(),
            }),
            ...(isAttachmentPickerAvailable && {
                PickAttachments: message => handlersRef.current.handlePickAttachments(message),
                PrepareVideo: message => handlersRef.current.handlePrepareVideo(message),
                ReadAttachment: message => handlersRef.current.handleReadAttachment(message),
            }),
            ...(isPhotoLibraryAvailable &&
                canKeepVideo && {
                    KeepLibraryVideo: message => handlersRef.current.handleKeepLibraryVideo(message),
                }),
            ...(isAttachmentPickerAvailable &&
                canReadVideoFrame && {
                    ReadVideoFrame: message => handlersRef.current.handleReadVideoFrame(message),
                }),
            ...(isAudioRecorderAvailable && {
                StartAudioRecording: message => handlersRef.current.handleStartAudioRecording(message),
                StopAudioRecording: message => handlersRef.current.handleStopAudioRecording(message),
            }),
            ...(isShareIntakeAvailable && {
                FetchShareIntake: message => handlersRef.current.handleFetchShareIntake(message),
                ReleaseShareIntake: message => handlersRef.current.handleReleaseShareIntake(message),
            }),
            ...(canSaveShareDestinations && {
                SaveShareDestinations: message => handlersRef.current.handleSaveShareDestinations(message),
            }),
            ...(canOpenFile && { OpenFile: message => handlersRef.current.handleOpenFile(message) }),
            ...(canSaveFile && { SaveFile: message => handlersRef.current.handleSaveFile(message) }),
        };

        (Object.keys(handlerMap) as WebMessageType[]).forEach(type => {
            const handler = handlerMap[type];
            if (handler) {
                bridge.registerHandler(type, handler as any);
            }
        });

        return () => {
            (Object.keys(handlerMap) as WebMessageType[]).forEach(type => {
                bridge.unregisterHandler(type);
            });
        };
    }, [
        bridge,
        isPhotoLibraryAvailable,
        isAttachmentPickerAvailable,
        isShareIntakeAvailable,
        canSaveShareDestinations,
        isAudioRecorderAvailable,
        canKeepVideo,
        canReadVideoFrame,
        canOpenFile,
        canSaveFile,
    ]);

    return { isIapLoading, showResumeOverlay, coverReload };
};
