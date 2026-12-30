export const ROUTES = {
    root: '/',

    auth: {
        login: '/auth/login',
        logout: '/auth/logout',
    },
    help: {
        root: '/help',
        topic: (slug: string) => `/help/${slug}`,
    },
    account: {
        signup: {
            root: '/account/signup',
            verify: '/account/signup/verify',
            password: '/account/signup/password',
        },
        resetPassword: {
            root: '/account/reset-password',
            verify: '/account/reset-password/verify',
            newPassword: '/account/reset-password/new-password',
        },
    },

    home: '/',

    notifications: '/notifications',

    miniApps: {
        root: '/miniapps',
        manage: '/miniapps/manage',
        register: '/miniapps/register',
        search: '/miniapps/search',
        favorites: '/miniapps/favorites',
        arrange: '/miniapps/arrange',
        detail: (id: string) => `/miniapps/detail/${encodeURIComponent(id)}`,
        edit: (id: string) => `/miniapps/edit/${encodeURIComponent(id)}`,
    },

    channels: {
        root: '/channels',
        room: (channelId: string) => `/channels/${channelId}/room`,
        thread: (channelId: string, rootNo: string | number) => `/channels/${channelId}/thread/${rootNo}`,
        settings: (channelId: string) => `/channels/${channelId}/settings`,
        invite: (channelId: string) => `/channels/${channelId}/invite`,
        inviteLink: (channelId: string) => `/channels/${channelId}/invite/link`,
        audio: (channelId: string, chatNo: number, idx: number) => `/channels/${channelId}/audio/${chatNo}/${idx}`,
        files: (channelId: string, tab?: string) => `/channels/${channelId}/files${tab ? `?tab=${tab}` : ''}`,
        startDm: '/channels/start-dm',
    },

    invite: {
        accept: '/invite/accept',
        contact: '/invite/contact',
        moveCloud: (cloudId: string) => `/invite/move/${encodeURIComponent(cloudId)}`,
        waiting: (inviteId: string) => `/invite/${inviteId}/waiting`,
        place: (placeId: string) => `/invite/place/${placeId}`,
        placeLink: (placeId: string) => `/invite/place/${placeId}/link`,
    },

    place: {
        detail: (placeId: string) => `/place/${placeId}`,
        settings: (placeId: string) => `/place/${placeId}/settings`,
        settingsDetail: (placeId: string) => `/place/${placeId}/settings/detail`,
        settingsEdit: (placeId: string) => `/place/${placeId}/settings/edit`,
        settingsProfile: (placeId: string) => `/place/${placeId}/settings/profile`,
        settingsProfileEdit: (placeId: string) => `/place/${placeId}/settings/profile/edit`,
        settingsChannels: (placeId: string) => `/place/${placeId}/settings/channels`,
        settingsMembers: (placeId: string) => `/place/${placeId}/settings/members`,
    },

    share: (id: string) => `/share?id=${encodeURIComponent(id)}`,

    search: {
        root: '/search',
    },

    subscription: {
        root: '/subscription',
        guide: '/subscription/guide',
        plans: '/subscription/plans',
        detail: '/subscription/detail',
        confirm: '/subscription/confirm',
        keep: '/subscription/keep',
    },

    onboarding: {
        setup: '/onboarding/setup',
    },

    mypage: {
        root: '/mypage',
        login: '/mypage/login',
        loginEmail: '/mypage/login/email',
        pairing: {
            code: '/mypage/login/pair',
            approve: '/mypage/pairing/approve',
            devices: '/mypage/devices',
        },
        account: {
            info: '/mypage/account',
            signIns: '/mypage/account/sign-ins',
            edit: '/mypage/edit',
        },
        cloud: {
            manage: '/mypage/cloud-manage',
            hub: (cloudId: string) => `/mypage/cloud-manage/${cloudId}`,
            edit: (cloudId: string) => `/mypage/cloud-manage/${cloudId}/edit`,
            detail: (cloudId: string) => `/mypage/cloud-manage/${cloudId}/detail`,
            places: (cloudId: string) => `/mypage/cloud-manage/${cloudId}/places`,
            keys: (cloudId: string) => `/mypage/cloud-manage/${cloudId}/keys`,
            usage: (cloudId: string) => `/mypage/cloud-manage/${cloudId}/usage`,
        },
        settings: {
            root: '/mypage/settings',
            notifications: '/mypage/settings/notifications',
            permissions: '/mypage/settings/permissions',
            lab: '/mypage/settings/lab',
        },
        policy: {
            root: '/mypage/policy',
            terms: '/mypage/policy/terms',
            licenses: '/mypage/policy/licenses',
            privacy: '/mypage/policy/privacy',
        },
        myKeys: '/mypage/keys',
        feedback: '/mypage/feedback',
    },
} as const;

export const ROUTE_PARAMS = {
    channelId: 'channelId',
    placeId: 'placeId',
} as const;
