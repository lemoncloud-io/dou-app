import '@testing-library/jest-dom';

import { createEvent, fireEvent, render, screen } from '@testing-library/react';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { MentionSuggestions } from './MentionSuggestions';
import type { MentionCandidate } from '../utils/mentionInput';

const EVERYONE: MentionCandidate = { id: '@everyone', label: 'all', everyone: true };
const PHOTO = 'https://example.test/minsu.png';
const MINSU: MentionCandidate = { id: 'u2', label: 'Minsu', avatar: { kind: 'inline', src: PHOTO } };
const RAIN: MentionCandidate = { id: 'u3', label: '레인' };

describe('MentionSuggestions', () => {
    it('draws nothing for an empty list', () => {
        const { container } = render(<MentionSuggestions candidates={[]} onPick={jest.fn()} />);

        expect(container).toBeEmptyDOMElement();
    });

    it('lists the rows in order inside a labelled listbox, everyone with its hint', () => {
        render(<MentionSuggestions candidates={[EVERYONE, MINSU, RAIN]} onPick={jest.fn()} />);

        expect(screen.getByRole('listbox', { name: 'chat.mention.listLabel' })).toBeInTheDocument();
        const options = screen.getAllByRole('option');
        expect(options.map(option => option.textContent)).toEqual([
            'chat.mention.everyone@all · chat.mention.everyoneHint',
            'Minsu',
            '레인',
        ]);
    });

    it('shows a member photo when there is one', () => {
        render(<MentionSuggestions candidates={[MINSU]} onPick={jest.fn()} />);

        expect(screen.getByRole('option').querySelector('img')).toHaveAttribute('src', PHOTO);
    });

    it('reports the tapped row', () => {
        const onPick = jest.fn();
        render(<MentionSuggestions candidates={[EVERYONE, MINSU]} onPick={onPick} />);

        fireEvent.click(screen.getByRole('option', { name: /Minsu/ }));

        expect(onPick).toHaveBeenCalledWith(MINSU);
    });

    it('cancels mousedown so the field keeps focus', () => {
        render(<MentionSuggestions candidates={[MINSU]} onPick={jest.fn()} />);
        const option = screen.getByRole('option');
        const event = createEvent.mouseDown(option);

        fireEvent(option, event);

        expect(event.defaultPrevented).toBe(true);
    });

    it.each([
        ['mouse', false],
        ['touch', true],
    ])('lets a %s pointerdown through: %s', (pointerType, notCancelled) => {
        render(<MentionSuggestions candidates={[MINSU]} onPick={jest.fn()} />);
        const event = Object.assign(new Event('pointerdown', { bubbles: true, cancelable: true }), { pointerType });

        expect(fireEvent(screen.getByRole('option'), event)).toBe(notCancelled);
    });
});
