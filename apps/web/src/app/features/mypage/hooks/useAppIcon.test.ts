import { act, renderHook, waitFor } from '@testing-library/react';

import { logger } from '@chatic/logger';

import { shellCapabilities } from '../../../bridge/shellCapabilities';
import { recordAppIconChange } from '../../../runtime/telemetry/appIcon';
import { useAppIconStore } from '../stores/useAppIconStore';
import { isDefaultAppIcon, useAppIcon } from './useAppIcon';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@chatic/logger', () => ({
    logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock('../../../runtime/telemetry/appIcon', () => ({ recordAppIconChange: jest.fn() }));
const mockIsNative = jest.fn((): boolean => false);
const mockAppIcon = { current: jest.fn(), options: jest.fn(), change: jest.fn() };
jest.mock('@chatic/runtime-react', () => {
    const { browserAppShell, fakeRuntimeModule } = require('@chatic/runtime-react/testing');
    return fakeRuntimeModule({
        get appShell() {
            return { ...browserAppShell(), appIcon: mockIsNative() ? mockAppIcon : null };
        },
    });
});

const mockFrame = () => {
    mockAppIcon.current.mockResolvedValue({ supported: true, iconName: 'alt' });
    mockAppIcon.options.mockResolvedValue([{ id: 'alt', label: 'Alt Icon' }]);
    mockAppIcon.change.mockResolvedValue({ iconName: 'alt' });
};

const mockSilentFrame = () => {
    mockAppIcon.current.mockResolvedValue(null);
    mockAppIcon.options.mockResolvedValue(null);
    mockAppIcon.change.mockResolvedValue(null);
};

const reportShell = (supportedWebMessages: string[]) =>
    shellCapabilities.setReport({ protocolVersion: '2.6.0', supportedWebMessages, supportedAppMessages: [] });

beforeEach(() => {
    jest.clearAllMocks();
    useAppIconStore.setState(useAppIconStore.getInitialState(), true);
    reportShell(['FetchAppIcon']);
});

afterEach(() => {
    act(() => shellCapabilities.reset());
});

describe('useAppIcon — 네이티브 앱 아이콘', () => {
    it('비네이티브에서는 브릿지를 호출하지 않고 기본값을 유지한다', () => {
        mockIsNative.mockReturnValue(false);
        const { result } = renderHook(() => useAppIcon());

        expect(mockAppIcon.current).not.toHaveBeenCalled();
        expect(mockAppIcon.options).not.toHaveBeenCalled();
        expect(result.current.isSupported).toBe(false);
        expect(result.current.currentIcon).toBe('default');
    });

    it('네이티브에서는 마운트 시 아이콘 상태와 목록을 불러온다', async () => {
        mockIsNative.mockReturnValue(true);
        mockFrame();
        const { result } = renderHook(() => useAppIcon());

        await waitFor(() => expect(result.current.isSupported).toBe(true));
        expect(result.current.currentIcon).toBe('alt');
        expect(result.current.availableIcons).toEqual([{ id: 'alt', label: 'Alt Icon' }]);
    });

    it('selectIcon이 성공하면 현재 아이콘을 갱신하고 true를 반환한다', async () => {
        mockIsNative.mockReturnValue(true);
        mockFrame();
        const { result } = renderHook(() => useAppIcon());

        let changed: boolean | undefined;
        await act(async () => {
            changed = await result.current.selectIcon('alt');
        });

        expect(changed).toBe(true);
        expect(result.current.currentIcon).toBe('alt');
    });

    it('selectIcon이 실패하면 false를 반환한다', async () => {
        mockIsNative.mockReturnValue(true);
        mockSilentFrame();
        const { result } = renderHook(() => useAppIcon());

        let changed: boolean | undefined;
        await act(async () => {
            changed = await result.current.selectIcon('alt');
        });

        expect(changed).toBe(false);
    });
});

describe('isDefaultAppIcon', () => {
    it('treats every name the primary icon goes by as the default', () => {
        expect(isDefaultAppIcon(null)).toBe(true);
        expect(isDefaultAppIcon('default')).toBe(true);
        expect(isDefaultAppIcon('DefaultIcon')).toBe(true);
    });

    it('does not treat an alternate as the default', () => {
        expect(isDefaultAppIcon('WhiteIcon')).toBe(false);
    });
});

describe('useAppIcon — the primary icon reported by its stored name', () => {
    it('labels DefaultIcon as the default icon', async () => {
        mockIsNative.mockReturnValue(true);
        mockAppIcon.current.mockResolvedValue({ supported: true, iconName: 'DefaultIcon' });
        mockAppIcon.options.mockResolvedValue([{ id: null, label: 'Default' }]);
        const { result } = renderHook(() => useAppIcon());

        await waitFor(() => expect(result.current.currentIcon).toBe('DefaultIcon'));
        expect(result.current.currentIconLabel).toBe('mypage.appIcon.default');
    });
});

describe('useAppIcon — the change statistic', () => {
    it('records a successful change from the icon in use to the one the app applied', async () => {
        mockIsNative.mockReturnValue(true);
        mockAppIcon.current.mockResolvedValue({ supported: true, iconName: 'DefaultIcon' });
        mockAppIcon.options.mockResolvedValue([]);
        mockAppIcon.change.mockResolvedValue({ iconName: 'MidnightIcon' });
        const { result } = renderHook(() => useAppIcon());
        await waitFor(() => expect(result.current.currentIcon).toBe('DefaultIcon'));

        await act(async () => {
            await result.current.selectIcon('MidnightIcon');
        });

        expect(recordAppIconChange).toHaveBeenCalledWith('DefaultIcon', 'MidnightIcon');
    });

    it('records nothing when the app did not apply the change', async () => {
        mockIsNative.mockReturnValue(true);
        mockAppIcon.current.mockResolvedValue({ supported: true, iconName: 'DefaultIcon' });
        mockAppIcon.options.mockResolvedValue([]);
        mockAppIcon.change.mockResolvedValue(null);
        const { result } = renderHook(() => useAppIcon());

        await act(async () => {
            await result.current.selectIcon('MidnightIcon');
        });

        expect(recordAppIconChange).not.toHaveBeenCalled();
    });
});

describe('useAppIcon — a frame without alternate icons', () => {
    it('changes nothing and reports the change as not made', async () => {
        mockIsNative.mockReturnValue(false);
        const { result } = renderHook(() => useAppIcon());

        let changed: boolean | undefined;
        await act(async () => {
            changed = await result.current.selectIcon('alt');
        });

        expect(changed).toBe(false);
        expect(mockAppIcon.change).not.toHaveBeenCalled();
        expect(recordAppIconChange).not.toHaveBeenCalled();
    });
});

describe('useAppIcon — what the shell says it supports', () => {
    it('asks nothing and logs nothing on a shell without an app icon handler', () => {
        mockIsNative.mockReturnValue(true);
        mockAppIcon.current.mockRejectedValue(new Error('no handler'));
        mockAppIcon.options.mockRejectedValue(new Error('no handler'));
        reportShell(['OpenURL']);
        const { result } = renderHook(() => useAppIcon());

        expect(mockAppIcon.current).not.toHaveBeenCalled();
        expect(mockAppIcon.options).not.toHaveBeenCalled();
        expect(logger.error).not.toHaveBeenCalled();
        expect(result.current.isSupported).toBe(false);
    });

    it('asks once the report arrives after the first render', async () => {
        mockIsNative.mockReturnValue(true);
        mockFrame();
        shellCapabilities.reset();
        const { result } = renderHook(() => useAppIcon());
        expect(mockAppIcon.current).not.toHaveBeenCalled();

        act(() => reportShell(['FetchAppIcon']));

        await waitFor(() => expect(result.current.isSupported).toBe(true));
        expect(result.current.availableIcons).toEqual([{ id: 'alt', label: 'Alt Icon' }]);
        expect(mockAppIcon.current).toHaveBeenCalledTimes(1);
        expect(mockAppIcon.options).toHaveBeenCalledTimes(1);
    });
});

describe('useAppIcon — a screen opened again', () => {
    it('knows the icon status on its first render, before the shell answers again', async () => {
        mockIsNative.mockReturnValue(true);
        mockFrame();
        const first = renderHook(() => useAppIcon());
        await waitFor(() => expect(first.result.current.isSupported).toBe(true));
        first.unmount();

        mockAppIcon.current.mockReturnValue(new Promise(() => undefined));
        mockAppIcon.options.mockReturnValue(new Promise(() => undefined));
        const again = renderHook(() => useAppIcon());

        expect(again.result.current.isSupported).toBe(true);
        expect(again.result.current.currentIcon).toBe('alt');
        expect(again.result.current.availableIcons).toEqual([{ id: 'alt', label: 'Alt Icon' }]);
    });
});
