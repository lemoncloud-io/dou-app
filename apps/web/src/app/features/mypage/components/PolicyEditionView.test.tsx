import { fireEvent, render, screen } from '@testing-library/react';

import { PrivacyPage } from '../pages/PrivacyPage';
import { TermsPage } from '../pages/TermsPage';

const mockPolicy = {
    language: 'ko',
    state: 'ready' as 'ready' | 'pending' | 'error' | 'staleError',
    calls: [] as [string, string][],
    refetch: jest.fn(),
};

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string) => k, i18n: { language: mockPolicy.language } }),
}));
jest.mock('@chatic/design-system-components-mobile', () => ({
    Button: ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => (
        <button type="button" onClick={onClick}>
            {children}
        </button>
    ),
}));
jest.mock('../../../ui/components', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
jest.mock('../../../ui/components/SafeAreaBottomSpacer', () => ({ SafeAreaBottomSpacer: () => null }));
jest.mock('@chatic/runtime-react', () => ({
    runtime: {
        data: {
            usePolicyEdition: (document: string, language: string) => {
                mockPolicy.calls.push([document, language]);
                return {
                    isPending: mockPolicy.state === 'pending',
                    isError: mockPolicy.state === 'error' || mockPolicy.state === 'staleError',
                    isFetching: false,
                    refetch: mockPolicy.refetch,
                    data:
                        mockPolicy.state === 'ready' || mockPolicy.state === 'staleError'
                            ? {
                                  effectiveDate: '2026-04-02',
                                  sections: [
                                      { title: '제1조', content: '첫째\n둘째' },
                                      {
                                          title: '제2조',
                                          content: '<script>x</script>',
                                          subsections: [{ title: '2.1', content: '항' }],
                                      },
                                  ],
                              }
                            : undefined,
                };
            },
        },
    },
}));

beforeEach(() => {
    mockPolicy.language = 'ko';
    mockPolicy.state = 'ready';
    mockPolicy.calls = [];
    mockPolicy.refetch.mockClear();
});

describe('policy pages', () => {
    it('reads the terms in the app language and renders sections, paragraphs and subsections', () => {
        render(<TermsPage />);

        expect(mockPolicy.calls[0]).toEqual(['terms', 'ko']);
        expect(screen.getByRole('heading', { name: 'mypage.policy.terms' })).toBeTruthy();
        expect(screen.getByText(/2026-04-02/)).toBeTruthy();
        expect(screen.getByText('첫째')).toBeTruthy();
        expect(screen.getByText('둘째')).toBeTruthy();
        expect(screen.getByRole('heading', { name: '2.1' })).toBeTruthy();
    });

    it('renders markup in the text as text', () => {
        const { container } = render(<TermsPage />);

        expect(screen.getByText('<script>x</script>')).toBeTruthy();
        expect(container.querySelector('script')).toBeNull();
    });

    it('asks for English in any language other than Korean', () => {
        mockPolicy.language = 'ja';
        render(<PrivacyPage />);

        expect(mockPolicy.calls[0]).toEqual(['privacy', 'en']);
    });

    it('shows a loading line while reading', () => {
        mockPolicy.state = 'pending';
        render(<TermsPage />);

        expect(screen.getByRole('status').textContent).toContain('common.loading');
    });

    it('keeps the text it shows when a later refetch fails', () => {
        mockPolicy.state = 'staleError';
        render(<TermsPage />);

        expect(screen.getByText('첫째')).toBeTruthy();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('offers a retry when the read fails', () => {
        mockPolicy.state = 'error';
        render(<TermsPage />);

        expect(screen.getByRole('alert').textContent).toContain('mypage.policy.loadFailed');
        fireEvent.click(screen.getByRole('button', { name: 'mypage.policy.retry' }));
        expect(mockPolicy.refetch).toHaveBeenCalledTimes(1);
    });
});
