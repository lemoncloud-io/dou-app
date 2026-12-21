import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import type * as AppRuntimeModule from '@chatic/runtime-react';

import '../../../../i18n';

import { PolicyListPage } from './PolicyListPage';
import { PrivacyPage } from './PrivacyPage';
import { TermsPage } from './TermsPage';

const policy = vi.hoisted(() => ({
    state: 'ready' as 'ready' | 'pending' | 'error' | 'staleError',
    calls: [] as [string, string][],
    refetch: vi.fn(),
}));

vi.mock('@chatic/runtime-react', async () => {
    const actual = await vi.importActual<typeof AppRuntimeModule>('@chatic/runtime-react');
    return {
        ...actual,
        runtime: {
            ...actual.runtime,
            data: {
                ...actual.runtime.data,
                usePolicyEdition: (document: string, language: string) => {
                    policy.calls.push([document, language]);
                    return {
                        isPending: policy.state === 'pending',
                        isError: policy.state === 'error' || policy.state === 'staleError',
                        isFetching: false,
                        refetch: policy.refetch,
                        data:
                            policy.state === 'ready' || policy.state === 'staleError'
                                ? {
                                      document,
                                      language,
                                      effective: '2026-04-02',
                                      title: 'Terms',
                                      effectiveDate: 'April 2, 2026',
                                      sections: [
                                          { title: 'Article 1', content: 'first\nsecond' },
                                          {
                                              title: 'Article 2',
                                              content: '<b>not markup</b>',
                                              subsections: [{ title: 'Clause 2.1', content: 'clause' }],
                                          },
                                      ],
                                  }
                                : undefined,
                    };
                },
            },
        },
    };
});

const navProbe = vi.hoisted(() => ({ path: '' }));
const NavProbe = () => {
    navProbe.path = useLocation().pathname;
    return null;
};

const renderAt = (path: string) =>
    render(
        <MemoryRouter initialEntries={[path]}>
            <NavProbe />
            <Routes>
                <Route path="/account/policies" element={<PolicyListPage />} />
                <Route path="/account/policies/terms" element={<TermsPage />} />
                <Route path="/account/policies/privacy" element={<PrivacyPage />} />
            </Routes>
        </MemoryRouter>
    );

describe('Policy pages', () => {
    beforeEach(() => {
        cleanup();
        navProbe.path = '';
        policy.state = 'ready';
        policy.calls = [];
        policy.refetch.mockClear();
    });

    it('lists terms and privacy into their pages', () => {
        renderAt('/account/policies');

        fireEvent.click(screen.getByText('Terms of service'));

        expect(navProbe.path).toBe('/account/policies/terms');
    });

    it('reads the terms edition and renders its sections, paragraphs and subsections', () => {
        renderAt('/account/policies/terms');

        expect(policy.calls[0]).toEqual(['terms', 'en']);
        expect(screen.getByText(/April 2, 2026/)).toBeTruthy();
        expect(screen.getByRole('heading', { name: 'Article 1' })).toBeTruthy();
        expect(screen.getByText('first')).toBeTruthy();
        expect(screen.getByText('second')).toBeTruthy();
        expect(screen.getByRole('heading', { name: 'Clause 2.1' })).toBeTruthy();
    });

    it('shows markup in the text as text', () => {
        renderAt('/account/policies/terms');

        expect(screen.getByText('<b>not markup</b>')).toBeTruthy();
        expect(document.querySelector('main b')).toBeNull();
    });

    it('reads the privacy edition', () => {
        renderAt('/account/policies/privacy');

        expect(policy.calls[0]).toEqual(['privacy', 'en']);
    });

    it('shows a loading line while the edition is read', () => {
        policy.state = 'pending';
        renderAt('/account/policies/terms');

        expect(screen.getByRole('status').textContent).toContain('Loading');
    });

    it('offers a retry when the read fails', () => {
        policy.state = 'error';
        renderAt('/account/policies/terms');

        expect(screen.getByRole('alert').textContent).toContain("Couldn't load this page");
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(policy.refetch).toHaveBeenCalledTimes(1);
    });

    it('keeps the text it shows when a later refetch fails', () => {
        policy.state = 'staleError';
        renderAt('/account/policies/terms');

        expect(screen.getByRole('heading', { name: 'Article 1' })).toBeTruthy();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('leaves the terms prose selectable', () => {
        renderAt('/account/policies/terms');

        expect(document.querySelector('main .select-text')).not.toBeNull();
    });
});
