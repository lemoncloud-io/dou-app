import { act, render } from '@testing-library/react';

import { runtime } from '@chatic/runtime-react';
import { ThemeApplier } from './ThemeApplier';

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        settings: { set: jest.fn(), useConfigValue: jest.fn() },
    })
);

const mockUseConfigValue = runtime.settings.useConfigValue as jest.MockedFunction<
    typeof runtime.settings.useConfigValue
>;

const listeners = new Set<() => void>();
let osPrefersDark = false;

const setOsPrefersDark = (next: boolean) => {
    osPrefersDark = next;
    listeners.forEach(listener => listener());
};

beforeAll(() => {
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
        get matches() {
            return osPrefersDark;
        },
        media: query,
        addEventListener: (_: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }));
});

beforeEach(() => {
    localStorage.clear();
    listeners.clear();
    osPrefersDark = false;
    mockUseConfigValue.mockReturnValue('system');
    document.documentElement.classList.remove('light', 'dark');
    document.getElementById('theme-color-meta')?.remove();
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.id = 'theme-color-meta';
    meta.content = '#ffffff';
    document.head.appendChild(meta);
});

const rootClasses = () => document.documentElement.classList;
const themeColor = () => document.getElementById('theme-color-meta')?.getAttribute('content');

describe('ThemeApplier — <html> 클래스 적용', () => {
    it("theme='light'면 html에 light 클래스를 적용한다", () => {
        mockUseConfigValue.mockReturnValue('light');
        render(<ThemeApplier />);

        expect(rootClasses().contains('light')).toBe(true);
        expect(rootClasses().contains('dark')).toBe(false);
    });

    it("theme='system' + OS 다크면 dark 클래스를 적용한다", () => {
        osPrefersDark = true;
        render(<ThemeApplier />);

        expect(rootClasses().contains('dark')).toBe(true);
        expect(rootClasses().contains('light')).toBe(false);
    });

    it("theme='system'일 때 OS 스킴이 바뀌면 클래스가 갈아끼워진다", () => {
        render(<ThemeApplier />);
        expect(rootClasses().contains('light')).toBe(true);

        act(() => setOsPrefersDark(true));
        expect(rootClasses().contains('dark')).toBe(true);
        expect(rootClasses().contains('light')).toBe(false);
    });

    it('설정값이 바뀌면 클래스가 즉시 반영된다', () => {
        const { rerender } = render(<ThemeApplier />);
        expect(rootClasses().contains('light')).toBe(true);

        mockUseConfigValue.mockReturnValue('dark');
        rerender(<ThemeApplier />);

        expect(rootClasses().contains('dark')).toBe(true);
        expect(rootClasses().contains('light')).toBe(false);
    });
});

describe('ThemeApplier — 시스템 UI 색상 동기화', () => {
    it('마운트 시 theme-color를 테마에 맞춘다', () => {
        mockUseConfigValue.mockReturnValue('dark');
        render(<ThemeApplier />);

        expect(themeColor()).toBe('#1c1c1c');
    });

    it('인앱 테마 변경이 리로드 없이 theme-color에 반영된다', () => {
        mockUseConfigValue.mockReturnValue('light');
        const { rerender } = render(<ThemeApplier />);
        expect(themeColor()).toBe('#ffffff');

        mockUseConfigValue.mockReturnValue('dark');
        rerender(<ThemeApplier />);

        expect(themeColor()).toBe('#1c1c1c');
    });

    it("theme='system'에서 OS 스킴이 바뀌면 함께 따라간다", () => {
        render(<ThemeApplier />);
        expect(themeColor()).toBe('#ffffff');

        act(() => setOsPrefersDark(true));

        expect(themeColor()).toBe('#1c1c1c');
    });

    it('id가 아니라 name으로 meta를 찾는다', () => {
        document.getElementById('theme-color-meta')?.removeAttribute('id');
        mockUseConfigValue.mockReturnValue('dark');

        render(<ThemeApplier />);

        expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#1c1c1c');
    });

    it('theme-color meta가 아예 없어도 예외 없이 동작한다', () => {
        document.getElementById('theme-color-meta')?.remove();
        mockUseConfigValue.mockReturnValue('dark');

        expect(() => render(<ThemeApplier />)).not.toThrow();
        expect(rootClasses().contains('dark')).toBe(true);
    });
});

describe('ThemeApplier with a skin from the shell', () => {
    const skin = {
        format: 'dou-skin',
        version: 1,
        name: 'blackbean',
        light: { background: '268 30% 98%' },
        dark: { background: '265 18% 9%' },
    };
    const hand = (value: unknown) =>
        act(() => {
            window.CHATIC_APP_SKIN = value;
            window.dispatchEvent(new Event('dou:skin'));
        });
    const barColor = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
    const style = () => document.getElementById('dou-skin')?.textContent ?? null;

    beforeEach(() => {
        const [first, ...rest] = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
        rest.forEach(meta => meta.remove());
        first?.setAttribute('content', '#ffffff');
    });

    afterEach(() => hand(null));

    it('paints the skin it finds at the start', () => {
        window.CHATIC_APP_SKIN = skin;
        render(<ThemeApplier />);
        expect(style()).toContain('--background:268 30% 98%;');
        expect(barColor()).toBe('hsl(268 30% 98%)');
    });

    it('paints the colours of the other mode when the mode changes', () => {
        window.CHATIC_APP_SKIN = skin;
        const { rerender } = render(<ThemeApplier />);
        mockUseConfigValue.mockReturnValue('dark');
        rerender(<ThemeApplier />);
        expect(style()).toContain('--background:265 18% 9%;');
        expect(document.querySelectorAll('#dou-skin')).toHaveLength(1);
    });

    it('takes a skin and drops it again without a reload', () => {
        render(<ThemeApplier />);
        expect(style()).toBeNull();
        hand(skin);
        expect(style()).toContain('--background:268 30% 98%;');
        hand(null);
        expect(style()).toBeNull();
        expect(barColor()).toBe('#ffffff');
    });

    it('keeps the default colours when the skin cannot be read', () => {
        render(<ThemeApplier />);
        hand({ ...skin, light: { background: 'red' } });
        expect(style()).toBeNull();
    });
});
