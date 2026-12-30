interface Stub {
    mockResolvedValue(value: unknown): unknown;
}

export const makeV2Mocks = <M extends Stub>(stub: () => M) => ({
    openSubWebView: stub(),
    toast: stub(),
    navigate: stub(),
    upload: stub(),
    address: stub(),
    closed: null as ((closed: unknown) => void) | null,
    selection: { selectedCloudId: 'c1' as string | null, selectedSiteId: 'p1' },
    owned: [] as { id: string; name?: string }[],
    invited: [] as { id: string; name?: string }[],
    repo: {
        listMiniApps: stub(),
        addMiniApp: stub(),
        updateMiniApp: stub(),
        removeMiniApp: stub(),
        listFavoriteMiniApps: stub(),
        changeFavoriteMiniApps: stub(),
    },
    reset() {
        window.localStorage.clear();
        this.selection = { selectedCloudId: 'c1', selectedSiteId: 'p1' };
        this.owned = [];
        this.invited = [{ id: 'c1', name: 'Team' }];
        this.repo.listFavoriteMiniApps.mockResolvedValue([]);
        this.upload.mockResolvedValue('up-1');
        this.address.mockResolvedValue(null);
        this.openSubWebView.mockResolvedValue({ via: 'subWebView', viewId: 'view-1' });
    },
});

export const ME = 'uid-c1';
