import '@testing-library/jest-dom';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

let mockEnabled = true;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('../../../ui/components', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
jest.mock('../../../ui/components/SafeAreaBottomSpacer', () => ({ SafeAreaBottomSpacer: () => null }));
jest.mock('../../../hooks/useOneScreenLoginEnabled', () => ({ useOneScreenLoginEnabled: () => mockEnabled }));

import { ROUTES } from '../../../routes/paths';
import { HELP_SECTIONS, helpCardKeys } from '../topics';
import { HelpRoutes } from './index';

const Where = () => {
    const { pathname, hash } = useLocation();
    return <output data-testid="where">{`${pathname}${hash}`}</output>;
};

const renderAt = (path: string) =>
    render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route path="/help/*" element={<HelpRoutes />} />
                <Route path="/" element={<p>home</p>} />
            </Routes>
            <Where />
        </MemoryRouter>
    );

let scrolled: string[];

beforeEach(() => {
    mockEnabled = true;
    scrolled = [];
    Element.prototype.getBoundingClientRect = function (this: Element) {
        const section = this.closest('section');
        const top = this.hasAttribute('data-help-sticky')
            ? 0
            : section
              ? 1000 + Array.from(document.querySelectorAll('section')).indexOf(section) * 1000
              : 0;
        const height = this.hasAttribute('data-help-sticky') ? 120 : 0;
        return {
            top,
            height,
            bottom: top + height,
            left: 0,
            right: 0,
            width: 0,
            x: 0,
            y: top,
            toJSON: () => ({}),
        } as DOMRect;
    };
    Element.prototype.scrollTo = jest.fn(function (this: Element, options?: ScrollToOptions | number) {
        const top = typeof options === 'object' ? (options.top ?? 0) : 0;
        const index = (top + 120) / 1000 - 1;
        scrolled.push(HELP_SECTIONS[index] ? `help-${HELP_SECTIONS[index].slug}` : `top:${top}`);
    }) as typeof Element.prototype.scrollTo;
});

describe('help', () => {
    it('/help is one page with a chip and a section for each of the four topics, in order', () => {
        renderAt('/help');

        expect(screen.getByRole('heading', { level: 1, name: 'help.title' })).toBeInTheDocument();
        expect(HELP_SECTIONS.map(section => section.slug)).toEqual(['account', 'sign-in', 'other-device', 'invited']);
        const chips = within(screen.getByTestId('help-chips')).getAllByRole('button');
        expect(chips.map(chip => chip.textContent)).toEqual(
            HELP_SECTIONS.map(section => `help.sections.${section.id}.title`)
        );
        for (const section of HELP_SECTIONS) {
            const block = within(screen.getByTestId(`help-section-${section.slug}`));
            expect(block.getByRole('heading', { level: 2 })).toHaveTextContent(`help.sections.${section.id}.title`);
            for (const card of section.cards) {
                for (const key of helpCardKeys(section, card)) {
                    expect(block.getByText(`help.${key}`)).toBeInTheDocument();
                }
            }
            expect(block.getAllByText(/^help\.faq\..*\.q$/).map(node => node.textContent)).toEqual(
                section.questions.map(question => `help.faq.${question}.q`)
            );
        }
        expect(scrolled).toEqual([]);
    });

    it.each(HELP_SECTIONS.map(section => [section.slug] as const))('the %s chip scrolls to its section', slug => {
        renderAt('/help');
        const chip = within(screen.getByTestId('help-chips')).getAllByRole('button')[
            HELP_SECTIONS.findIndex(section => section.slug === slug)
        ];

        fireEvent.click(chip);

        expect(scrolled).toEqual([`help-${slug}`]);
        expect(chip).toHaveAttribute('aria-pressed', 'true');
    });

    it('signing in on another device is three numbered steps', () => {
        renderAt('/help');

        const steps = within(screen.getByTestId('help-section-other-device'))
            .getAllByRole('listitem')
            .map(item => item.textContent);
        expect(steps).toEqual([
            '1help.sections.otherDevice.cards.qr.steps.1',
            '2help.sections.otherDevice.cards.qr.steps.2',
            '3help.sections.otherDevice.cards.qr.steps.3',
        ]);
    });

    it('a question opens in place', () => {
        renderAt('/help');
        const details = screen.getByText('help.faq.newPhone.q').closest('details') as HTMLDetailsElement;

        expect(details.open).toBe(false);
        fireEvent.click(screen.getByText('help.faq.newPhone.q'));
        expect(details.open).toBe(true);
    });

    it.each(HELP_SECTIONS.map(section => [section.slug] as const))(
        'an old /help/%s link opens /help at that section',
        slug => {
            renderAt(ROUTES.help.topic(slug));

            expect(screen.getByTestId('where')).toHaveTextContent(`/help#${slug}`);
            expect(scrolled).toEqual([`help-${slug}`]);
            expect(within(screen.getByTestId('help-chips')).getByRole('button', { pressed: true })).toBeInTheDocument();
        }
    );

    it('an unknown section goes to the top of /help', () => {
        renderAt('/help/nothing-here');

        expect(screen.getByTestId('where').textContent).toBe('/help');
        expect(scrolled).toEqual([]);
    });

    it('goes home with the flag off', () => {
        mockEnabled = false;
        renderAt('/help');

        expect(screen.getByText('home')).toBeInTheDocument();
    });

    it.each(['ko', 'en'])('every help key the page reads has %s copy', lang => {
        const file = join(__dirname, `../../../../../public/locales/${lang}/translation.json`);
        const help = JSON.parse(readFileSync(file, 'utf8')).help;
        const keys = ['title', 'sectionsLabel', 'faqTitle'];
        for (const section of HELP_SECTIONS) {
            keys.push(`sections.${section.id}.title`);
            for (const card of section.cards) keys.push(...helpCardKeys(section, card));
            for (const question of section.questions) keys.push(`faq.${question}.q`, `faq.${question}.a`);
        }
        const missing = keys.filter(key => {
            const value = key
                .split('.')
                .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], help);
            return typeof value !== 'string' || value.length === 0;
        });

        expect(missing).toEqual([]);
    });
});
