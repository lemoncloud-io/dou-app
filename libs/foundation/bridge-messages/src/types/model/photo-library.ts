import type {
    KeptLibraryVideo,
    PhotoAlbums,
    PhotoAlbumsRequest,
    PhotoContent,
    PhotoLibraryAccess,
    PhotoLibraryAlbum,
    PhotoLibraryItem,
    PhotoLibraryMediaType,
    PhotoPage,
    PhotoSelection,
    PhotosRequest,
} from '@chatic/ports';

export type { PhotoLibraryAccess };

export type { PhotoLibraryAlbum };

export type { PhotoLibraryMediaType };

export type { PhotoLibraryItem };

export type ListPhotoAlbumsPayload = PhotoAlbumsRequest;

export type OnListPhotoAlbumsPayload = PhotoAlbums;

export type ListPhotosPayload = PhotosRequest;

export type OnListPhotosPayload = PhotoPage;

export type ReadPhotoPayload = {
    id: string;
};

export type OnReadPhotoPayload = PhotoContent;

export type ManagePhotoSelectionPayload = {};

export type OnManagePhotoSelectionPayload = PhotoSelection;

export type KeepLibraryVideoPayload = {
    id: string;
};

export type OnKeepLibraryVideoPayload = KeptLibraryVideo;

export type KeepLibraryVideoErrorCode = 'UNSUPPORTED' | 'TOO_LARGE' | 'PHOTO_MISSING' | 'READ_FAILED' | 'INVALID';
