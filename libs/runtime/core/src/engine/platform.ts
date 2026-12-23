import type { DeviceEnvironment } from '@chatic/transport';

export interface IssueReportOrigin {
    hasShellBridge: () => boolean;
    pageUrl: () => string;
}

export interface RuntimePlatform {
    issueOrigin: IssueReportOrigin;
    device: () => DeviceEnvironment;
}
