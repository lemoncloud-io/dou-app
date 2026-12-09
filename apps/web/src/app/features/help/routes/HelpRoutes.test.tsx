import '@testing-library/jest-dom';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';

let mockEnabled = true;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('../../../ui/components', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
jest.mock('../../../ui/components/SafeAreaBottomSpacer', () => ({ SafeAreaBottomSpacer: () => null }));
jest.mock('../../../hooks/useOneScreenLoginEnabled', () => ({ useOneScreenLoginEnabled: () => mockEnabled }));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => useNavigate() }));

import { HELP_TOPICS, helpCardKeys } from '../topics';
import { HelpRoutes } from './index';

const Where = () => <output data-testid="where">{useLocation().pathname}</output>;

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

beforeEach(() => {
    mockEnabled = true;
});

describe('help routes', () => {
    it('/help lists the four topics', () => {
        renderAt('/help');

        expect(screen.getByRole('heading', { name: 'help.title' })).toBeInTheDocument();
        expect(HELP_TOPICS.map(topic => topic.slug)).toEqual(['account', 'sign-in', 'other-device', 'invited']);
        for (const topic of HELP_TOPICS) {
            expect(screen.getByTestId(`help-topic-${topic.slug}`)).toHaveTextContent(`help.topics.${topic.id}.title`);
        }
    });

    it.each(HELP_TOPICS.map(topic => [topic.slug, topic] as const))(
        'tapping %s opens its detail with its cards and questions',
        (slug, topic) => {
            renderAt('/help');

            fireEvent.click(screen.getByTestId(`help-topic-${slug}`));

            expect(screen.getByTestId('where')).toHaveTextContent(`/help/${slug}`);
            expect(screen.getByRole('heading', { name: `help.topics.${topic.id}.title` })).toBeInTheDocument();
            for (const card of topic.cards) {
                for (const key of helpCardKeys(topic, card)) {
                    expect(screen.getByText(`help.${key}`)).toBeInTheDocument();
                }
            }
            for (const question of topic.questions) {
                expect(screen.getByText(`help.faq.${question}.q`)).toBeInTheDocument();
            }
        }
    );

    it('S9: the account topic explains the account, clouds and this device, and opens a question in place', () => {
        renderAt('/help/account');

        for (const key of ['account', 'cloud', 'device']) {
            expect(screen.getByText(`help.topics.account.cards.${key}.title`)).toBeInTheDocument();
        }
        expect(screen.getAllByText(/^help\.faq\..*\.q$/).map(node => node.textContent)).toEqual([
            'help.faq.newPhone.q',
            'help.faq.numberChanged.q',
        ]);
        const details = screen.getByText('help.faq.newPhone.q').closest('details') as HTMLDetailsElement;
        expect(details.open).toBe(false);
        fireEvent.click(screen.getByText('help.faq.newPhone.q'));
        expect(details.open).toBe(true);
    });

    it('signing in on another device is three numbered steps', () => {
        renderAt('/help/other-device');

        const steps = screen.getAllByRole('listitem').map(item => item.textContent);
        expect(steps).toEqual([
            '1help.topics.otherDevice.cards.qr.steps.1',
            '2help.topics.otherDevice.cards.qr.steps.2',
            '3help.topics.otherDevice.cards.qr.steps.3',
        ]);
    });

    it('an unknown topic goes back to the list', () => {
        renderAt('/help/nothing-here');

        expect(screen.getByTestId('where')).toHaveTextContent(/^\/help$/);
        expect(screen.getByTestId('help-topics')).toBeInTheDocument();
    });

    it('goes home with the flag off', () => {
        mockEnabled = false;
        renderAt('/help/account');

        expect(screen.getByText('home')).toBeInTheDocument();
    });

    it.each(['ko', 'en'])('every help key the screens read has %s copy', lang => {
        const file = join(__dirname, `../../../../../public/locales/${lang}/translation.json`);
        const help = JSON.parse(readFileSync(file, 'utf8')).help;
        const keys = ['title', 'faqTitle'];
        for (const topic of HELP_TOPICS) {
            keys.push(`topics.${topic.id}.title`, `topics.${topic.id}.summary`);
            for (const card of topic.cards) keys.push(...helpCardKeys(topic, card));
            for (const question of topic.questions) keys.push(`faq.${question}.q`, `faq.${question}.a`);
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
