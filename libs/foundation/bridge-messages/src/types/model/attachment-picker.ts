import type {
    AttachmentContent,
    AttachmentMaxBytes,
    AttachmentPickRequest,
    AttachmentPickSource,
    AttachmentRefusalReason,
    PickedAttachment,
    PickedAttachments,
    PickedImageAttachment,
    PickedShellAttachment,
    PreparedVideo,
    RefusedAttachment,
    VideoFrame,
    VideoFrameRequest,
} from '@chatic/ports';

export type { AttachmentPickSource };

export type { AttachmentMaxBytes };

export type PickAttachmentsPayload = AttachmentPickRequest;

export type PickAttachmentsErrorCode = 'BUSY' | 'INVALID' | 'INTERNAL';

export type { PickedImageAttachment };

export type { PickedShellAttachment };

export type { PickedAttachment };

export type { AttachmentRefusalReason };

export type { RefusedAttachment };

export type OnPickAttachmentsPayload = PickedAttachments;

export type ReadAttachmentPayload = {
    uri: string;
};

export type OnReadAttachmentPayload = AttachmentContent;

export type ReadAttachmentErrorCode = 'INVALID' | 'SOURCE' | 'INTERNAL';

export type PrepareVideoErrorCode = 'TOO_LARGE' | 'UNSUPPORTED' | 'SOURCE' | 'SYSTEM' | 'INVALID';

export type PrepareVideoPayload = {
    uri: string;
};

export type OnPrepareVideoPayload = PreparedVideo;

export type ReadVideoFramePayload = VideoFrameRequest;

export type OnReadVideoFramePayload = VideoFrame;

export type ReadVideoFrameErrorCode = 'INVALID' | 'UNREADABLE';
