import { RELAY_CLOUD_ID } from '@chatic/data-model';
import { cloudStore, getUidInCloud } from '@chatic/session';

export interface ShareCredential {
    cid: string;
    siteId: string;
    uid: string;
    wss: string;
    token: string;
    authId: string;
    accountId: string;
    identityId: string;
    userAgent: string;
    deviceId: string;
}

export const readShareCredential = (
    cid: string,
    siteId: string,
    device: { userAgent: string; deviceId: string }
): ShareCredential | null => {
    if (cid === RELAY_CLOUD_ID || cloudStore.getSelectedCloudId() !== cid) return null;
    if (cloudStore.getSelectedSiteId() !== siteId) return null;
    const token = cloudStore.getCloudTokenOf(cid)?.Token;
    const wss = cloudStore.getWss();
    const uid = getUidInCloud(cid);
    if (!token?.identityToken || !token.authId || !token.accountId || !token.identityId || !wss || !uid) return null;
    if (!device.userAgent || !device.deviceId) return null;
    return {
        cid,
        siteId,
        uid,
        wss,
        token: token.identityToken,
        authId: token.authId,
        accountId: token.accountId,
        identityId: token.identityId,
        userAgent: device.userAgent,
        deviceId: device.deviceId,
    };
};
