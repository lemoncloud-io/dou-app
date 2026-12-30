const LIST_LAG_MS = 5_000;

interface NameHold {
    saving: number;
    savedName?: string;
    savedUntil: number;
}

const holds = new Map<string, NameHold>();

export const holdCloudName = (id: string): ((savedName?: string) => void) => {
    const hold = holds.get(id) ?? { saving: 0, savedUntil: 0 };
    hold.saving += 1;
    holds.set(id, hold);
    return savedName => {
        hold.saving -= 1;
        if (!savedName) return;
        hold.savedName = savedName;
        hold.savedUntil = Date.now() + LIST_LAG_MS;
    };
};

export const isCloudNameHeld = (id: string, listReadAt: number): boolean => {
    const hold = holds.get(id);
    return !!hold && (hold.saving > 0 || listReadAt < hold.savedUntil);
};

interface CloudNameSources {
    id: string;
    cachedName?: string;
    listedName?: string;
    listReadAt: number;
}

export const resolveCloudName = ({ id, cachedName, listedName, listReadAt }: CloudNameSources): string | undefined => {
    if (!listedName) return cachedName;
    if (!isCloudNameHeld(id, listReadAt)) return listedName;
    const hold = holds.get(id);
    return (hold?.saving ? cachedName : hold?.savedName) ?? cachedName ?? listedName;
};
