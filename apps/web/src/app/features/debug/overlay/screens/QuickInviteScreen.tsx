import { useState } from 'react';

import { isInPlaceList, runtime } from '@chatic/runtime-react';

import { useLinkedAccounts, type AccountLinkMode } from '../../../../hooks';
import { getSocketErrorCode } from '../../../../utils/errors';
import { PhoneVerifySheet } from '../../../auth/components/PhoneVerifySheet';
import { channelKindOf } from '../../../channels/lib/channelStereoPolicy';
import {
    DOU_HOME_CLOUD_ID,
    FictionalRangeExhaustedError,
    SessionPlaceMismatchError,
    useQuickInvite,
    useQuickInviteEnabled,
    type QuickInviteResult,
} from '../../../invite/hooks/useQuickInvite';
import { CopyRow } from '../../components';
import { useQuickInviteScreenStrings } from '../../i18n/screens/QuickInviteScreen';
import { useDebugObservation } from '../sharedObservationStore';

type QuickInviteMode = 'relay' | 'cloud';

const PLACE_TARGET = '';

interface IssuedInvite extends QuickInviteResult {
    mode: QuickInviteMode;
    link?: string;
    targetLabel?: string;
}

const formatExpiry = (expiredAt: number | undefined): string =>
    expiredAt ? new Date(expiredAt).toLocaleString() : '—';

export const QuickInviteScreen = () => {
    const strings = useQuickInviteScreenStrings();
    const { canToggle, isEnabled, setEnabled } = useQuickInviteEnabled();
    const { isGuest } = runtime.session.useRuntimeProfile();
    const { selectedCloudId, selectedSiteId } = runtime.session.useSessionSelection();
    const linked = useLinkedAccounts();
    const { issueRelay, issueCloud } = useQuickInvite();
    const { activeCloud } = useDebugObservation();

    const [mode, setMode] = useState<QuickInviteMode>('relay');
    const [roomTarget, setRoomTarget] = useState(PLACE_TARGET);
    const [isIssuing, setIsIssuing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [results, setResults] = useState<IssuedInvite[]>([]);
    const [verifyMode, setVerifyMode] = useState<AccountLinkMode | null>(null);
    const [wasRefused, setWasRefused] = useState(false);

    const isInCloud = !!selectedCloudId && selectedCloudId !== DOU_HOME_CLOUD_ID;
    const groupRooms = selectedSiteId
        ? (activeCloud?.channels ?? []).filter(
              channel => isInPlaceList(channel, selectedSiteId) && channelKindOf(channel.stereo) === 'group'
          )
        : [];
    const needsVerify = mode === 'relay' && (isGuest || linked.phone === 'absent' || wasRefused);
    const canIssue = mode === 'relay' || isInCloud;
    const openVerify = () => setVerifyMode(isGuest || wasRefused ? 'login' : 'link');

    const selectMode = (next: QuickInviteMode) => {
        setMode(next);
        setError(null);
    };

    const issueSelected = async (): Promise<IssuedInvite> => {
        if (mode === 'relay') return { ...(await issueRelay()), mode };
        const room = groupRooms.find(channel => channel.id === roomTarget);
        if (!selectedSiteId) throw new SessionPlaceMismatchError();
        const result = await issueCloud(
            room ? { siteId: selectedSiteId, channelId: room.id } : { siteId: selectedSiteId }
        );
        return { ...result, mode, targetLabel: room ? room.name || room.id : strings.cloud.placeTarget };
    };

    const handleIssue = async () => {
        if (isIssuing || !canIssue) return;
        setIsIssuing(true);
        setError(null);
        try {
            const result = await issueSelected();
            setResults(prev => [result, ...prev]);
        } catch (e) {
            if (getSocketErrorCode(e) === 403) {
                if (mode === 'relay') setWasRefused(true);
                setError(mode === 'relay' ? strings.forbidden : strings.cloud.forbidden);
            } else if (e instanceof SessionPlaceMismatchError) {
                setError(strings.cloud.placeChanged);
            } else if (e instanceof FictionalRangeExhaustedError) {
                setError(strings.exhausted);
            } else {
                setError(strings.failed(e instanceof Error ? e.message : String(e)));
            }
        } finally {
            setIsIssuing(false);
        }
    };

    return (
        <div className="flex flex-col gap-4 p-4">
            <div>
                <h1 className="text-[20px] font-semibold leading-[1.35]">{strings.title}</h1>
                <p className="mt-1 text-[13px] text-muted-foreground">{strings.subtitle}</p>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
                <span className="flex flex-col">
                    <span className="text-[14px] font-semibold text-foreground">{strings.toggleLabel}</span>
                    <span className="text-[12px] text-muted-foreground">{strings.toggleHint}</span>
                </span>
                <input
                    aria-label={strings.toggleLabel}
                    type="checkbox"
                    role="switch"
                    aria-checked={isEnabled}
                    checked={isEnabled}
                    disabled={!canToggle}
                    onChange={e => setEnabled(e.target.checked)}
                    className="h-5 w-5 shrink-0 accent-primary"
                />
            </label>

            {!canToggle && <p className="text-[13px] text-muted-foreground">{strings.locked}</p>}
            {canToggle && !isEnabled && <p className="text-[13px] text-muted-foreground">{strings.offNotice}</p>}

            {isEnabled && (
                <div role="radiogroup" aria-label={strings.modeLabel} className="grid grid-cols-2 gap-2">
                    {(['relay', 'cloud'] as const).map(option => (
                        <button
                            key={option}
                            type="button"
                            role="radio"
                            aria-checked={mode === option}
                            onClick={() => selectMode(option)}
                            className={`rounded-xl border px-3 py-2 text-left ${
                                mode === option ? 'border-foreground bg-muted' : 'border-border'
                            }`}
                        >
                            <span className="block text-[13px] font-semibold text-foreground">
                                {strings.modes[option].label}
                            </span>
                            <span className="block text-[11px] text-muted-foreground">
                                {strings.modes[option].hint}
                            </span>
                        </button>
                    ))}
                </div>
            )}

            {isEnabled && needsVerify && (
                <div className="flex flex-col gap-2 rounded-xl bg-muted px-4 py-3">
                    <p className="text-[13px] text-foreground">{strings.verifyNeeded}</p>
                    <button
                        type="button"
                        onClick={openVerify}
                        className="self-start rounded-md border border-border bg-background px-2 py-1 text-xs"
                    >
                        {strings.verifyStart}
                    </button>
                </div>
            )}

            {isEnabled && mode === 'cloud' && !isInCloud && (
                <p className="rounded-xl bg-muted px-4 py-3 text-[13px] text-foreground">{strings.cloud.notInCloud}</p>
            )}

            {isEnabled && mode === 'cloud' && isInCloud && (
                <label className="flex flex-col gap-1.5">
                    <span className="text-[14px] font-semibold text-foreground">{strings.cloud.targetLabel}</span>
                    <select
                        value={roomTarget}
                        onChange={e => setRoomTarget(e.target.value)}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[13px]"
                    >
                        <option value={PLACE_TARGET}>{strings.cloud.placeTarget}</option>
                        {groupRooms.map(channel => (
                            <option key={channel.id} value={channel.id}>
                                {strings.cloud.roomTarget(channel.name || channel.id)}
                            </option>
                        ))}
                    </select>
                    <span className="text-[12px] text-muted-foreground">{strings.cloud.targetHint}</span>
                    <span className="text-[12px] text-destructive">{strings.cloud.permanentMember}</span>
                </label>
            )}

            {isEnabled && (
                <button
                    type="button"
                    disabled={isIssuing || !canIssue}
                    onClick={() => void handleIssue()}
                    className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50"
                >
                    {isIssuing ? strings.issuing : strings.issue}
                </button>
            )}

            {error && <p className="break-all text-[12px] text-destructive">{error}</p>}

            {results.map(({ invite, phone, nationalPhone, name, mode: issuedMode, link, targetLabel }) => (
                <dl
                    key={`${issuedMode}-${invite.id ?? phone}`}
                    className="flex flex-col gap-1.5 rounded-xl border border-border px-3 py-2"
                >
                    <CopyRow label={strings.labels.kind} value={strings.modes[issuedMode].label} copyValue={null} />
                    {targetLabel && <CopyRow label={strings.labels.target} value={targetLabel} copyValue={null} />}
                    <CopyRow
                        label={strings.labels.phone}
                        value={`${nationalPhone} (${phone})`}
                        copyValue={nationalPhone}
                    />
                    <CopyRow label={strings.labels.name} value={name} copyValue={name} />
                    {invite.code && <CopyRow label={strings.labels.code} value={invite.code} copyValue={invite.code} />}
                    <CopyRow
                        label={strings.labels.link}
                        value={link ?? invite.deeplink}
                        copyValue={link ?? invite.deeplink}
                    />
                    <CopyRow label={strings.labels.expires} value={formatExpiry(invite.expiredAt)} copyValue={null} />
                    <p className="text-[11px] text-muted-foreground">{strings.acceptHint}</p>
                </dl>
            ))}

            {verifyMode && (
                <PhoneVerifySheet
                    mode={verifyMode}
                    onVerified={() => {
                        setVerifyMode(null);
                        setWasRefused(false);
                        setError(null);
                    }}
                    onClose={() => setVerifyMode(null)}
                />
            )}
        </div>
    );
};
