export type CloudKind = 'owned' | 'joined' | 'withoutLogin' | 'qrOpened' | 'cannotMove';

export interface CloudKindDefinition {
    labelKey: string;
    infoKey: string;
    tagClass: string;
}

export const CLOUD_KINDS: Readonly<Record<CloudKind, CloudKindDefinition>> = {
    owned: {
        labelKey: 'guestCloud.kind.mine',
        infoKey: 'guestCloud.kind.mineInfo',
        tagClass: 'bg-secondary text-foreground',
    },
    joined: {
        labelKey: 'guestCloud.kind.joined',
        infoKey: 'guestCloud.kind.joinedInfo',
        tagClass: 'bg-[hsl(var(--primary)/0.16)] text-foreground',
    },
    withoutLogin: {
        labelKey: 'guestCloud.kind.deviceOnly',
        infoKey: 'guestCloud.kind.deviceOnlyInfo',
        tagClass: 'bg-[hsl(var(--warning,38_92%_50%)/0.16)] text-[hsl(30_100%_21%)] dark:text-[hsl(38_92%_60%)]',
    },
    qrOpened: {
        labelKey: 'guestCloud.kind.pairedOnly',
        infoKey: 'guestCloud.kind.pairedOnlyInfo',
        tagClass: 'bg-[hsl(var(--point-blue)/0.1)] text-point-blue',
    },
    cannotMove: {
        labelKey: 'guestCloud.kind.blocked',
        infoKey: 'guestCloud.kind.blockedInfo',
        tagClass: 'bg-[hsl(var(--destructive)/0.08)] text-destructive',
    },
};

export const cloudKindCanMove = (kind: CloudKind): boolean => kind === 'withoutLogin';
