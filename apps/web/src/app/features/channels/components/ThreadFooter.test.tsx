import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k),
        i18n: { language: 'ko' },
    }),
}));

jest.mock('@chatic/design-system-primitives', () => ({ cn: (...args: unknown[]) => args.filter(Boolean).join(' ') }));

jest.mock('@chatic/design-system-components-mobile', () => ({
    ImageAvatar: ({ src }: any) => <img data-testid="image-avatar" src={src} alt="" />,
    DefaultAvatar: () => <div data-testid="default-avatar" />,
}));
jest.mock('@chatic/design-system-chat-mobile', () => ({
    ThreadSummary: ({
        avatars,
        overflowCount,
        replyLabel,
        newReplyLabel,
        mentionLabel,
        preview,
        time,
        align,
        ...rest
    }: any) => (
        <button {...rest} data-align={align}>
            {avatars}
            {overflowCount > 0 && <span data-testid="overflow">+{overflowCount}</span>}
            <span data-testid="reply-label">{replyLabel}</span>
            {newReplyLabel && <span data-testid="new-reply-label">{newReplyLabel}</span>}
            {mentionLabel && <span data-testid="mention-label">{mentionLabel}</span>}
            {preview && <span data-testid="preview">{preview}</span>}
            {time && <span data-testid="time">{time}</span>}
        </button>
    ),
}));

import { ThreadFooter } from './ThreadFooter';
import type { ThreadMeta } from '../utils/buildThread';

const meta = (over: Partial<ThreadMeta> = {}): ThreadMeta => ({
    count: 2,
    lastReplyAt: 1,
    lastReplyNo: 7,
    repliers: [{ id: 'ada', avatar: { kind: 'inline', src: 'https://embed/ada.png' } }],
    entries: [
        { chatNo: 6, ownerId: 'ada' },
        { chatNo: 7, ownerId: 'bob' },
    ],
    ...over,
});

const baseProps = { meta: meta(), unseenCount: 0, onOpen: jest.fn() };

beforeEach(() => jest.clearAllMocks());

describe('ThreadFooter — 스레드 루트의 답글 푸터', () => {
    it('답글 수를 보여주고 탭하면 스레드를 연다', () => {
        const onOpen = jest.fn();
        render(<ThreadFooter {...baseProps} onOpen={onOpen} />);

        expect(screen.getByTestId('reply-label')).toHaveTextContent('chat.thread.replyCount');
        fireEvent.click(screen.getByRole('button'));
        expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it('안 본 답글이 있을 때만 새 댓글 수를 적는다', () => {
        const { rerender } = render(<ThreadFooter {...baseProps} unseenCount={0} />);
        expect(screen.queryByTestId('new-reply-label')).toBeNull();

        rerender(<ThreadFooter {...baseProps} unseenCount={3} />);
        expect(screen.getByTestId('new-reply-label')).toHaveTextContent('chat.thread.newReplyCount');
    });

    it('마지막 답글 시각을 방이 준 포맷터로 적는다', () => {
        const formatTime = jest.fn(() => '오후 12:06');
        render(<ThreadFooter {...baseProps} meta={meta({ lastReplyAt: 1_700_000_000_000 })} formatTime={formatTime} />);

        expect(formatTime).toHaveBeenCalledWith(new Date(1_700_000_000_000));
        expect(screen.getByTestId('time')).toHaveTextContent('오후 12:06');
    });

    it('마지막 답글 시각이 없으면 시각 칸을 비운다', () => {
        render(<ThreadFooter {...baseProps} meta={meta({ lastReplyAt: 0 })} formatTime={() => '오후 12:06'} />);

        expect(screen.queryByTestId('time')).toBeNull();
    });

    it('shows two replier faces and no counter, however many replied', () => {
        const repliers = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(id => ({
            id,
            avatar: { kind: 'inline' as const, src: `https://embed/${id}.png` },
        }));
        render(<ThreadFooter {...baseProps} meta={meta({ repliers, count: 7 })} />);

        expect(screen.getAllByTestId('image-avatar')).toHaveLength(2);
        expect(screen.queryByTestId('overflow')).toBeNull();
    });

    describe('the new-reply box', () => {
        const lastReply = { chatNo: 7, ownerId: 'bob', content: 'second place is better', parentId: '3' } as any;

        it('previews the newest reply as "Name: text" while replies are unseen', () => {
            render(
                <ThreadFooter
                    {...baseProps}
                    meta={meta({ lastReply })}
                    unseenCount={1}
                    nameOf={id => (id === 'bob' ? 'Mom' : id)}
                />
            );
            expect(screen.getByTestId('preview')).toHaveTextContent(
                'chat.thread.lastReply:{"name":"Mom","text":"second place is better"}'
            );
        });

        it('previews nothing while every reply has been seen', () => {
            render(<ThreadFooter {...baseProps} meta={meta({ lastReply })} unseenCount={0} nameOf={() => 'Mom'} />);
            expect(screen.queryByTestId('preview')).toBeNull();
        });

        it('says "mentions me" only when an unseen reply calls the reader', () => {
            const { rerender } = render(<ThreadFooter {...baseProps} unseenCount={1} mentionsMe={false} />);
            expect(screen.queryByTestId('mention-label')).toBeNull();

            rerender(<ThreadFooter {...baseProps} unseenCount={1} mentionsMe />);
            expect(screen.getByTestId('mention-label')).toHaveTextContent('chat.thread.mentionsMe');

            rerender(<ThreadFooter {...baseProps} unseenCount={0} mentionsMe />);
            expect(screen.queryByTestId('mention-label')).toBeNull();
        });
    });

    it('내 메시지의 푸터는 반대쪽으로 정렬한다', () => {
        render(<ThreadFooter {...baseProps} align="end" />);

        expect(screen.getByRole('button')).toHaveAttribute('data-align', 'end');
    });

    describe('아바타 해석 우선순위', () => {
        it('avatarOf가 임베드 owner$ 썸네일을 이긴다', () => {
            render(
                <ThreadFooter {...baseProps} avatarOf={() => ({ kind: 'inline', src: 'https://profile/ada.png' })} />
            );

            expect(screen.getByTestId('image-avatar')).toHaveAttribute('src', 'https://profile/ada.png');
        });

        it('avatarOf가 못 찾으면 임베드 값으로 폴백한다', () => {
            render(<ThreadFooter {...baseProps} avatarOf={() => ({ kind: 'none' })} />);

            expect(screen.getByTestId('image-avatar')).toHaveAttribute('src', 'https://embed/ada.png');
        });

        it('임베드가 없는 낙관 답글도 프로필로 아바타가 뜬다', () => {
            render(
                <ThreadFooter
                    {...baseProps}
                    meta={meta({ repliers: [{ id: 'ada', avatar: { kind: 'none' } }] })}
                    avatarOf={() => ({ kind: 'inline', src: 'https://profile/ada.png' })}
                />
            );

            expect(screen.getByTestId('image-avatar')).toHaveAttribute('src', 'https://profile/ada.png');
        });

        it('둘 다 없으면 기본 아바타를 쓴다', () => {
            render(
                <ThreadFooter {...baseProps} meta={meta({ repliers: [{ id: 'ada', avatar: { kind: 'none' } }] })} />
            );

            expect(screen.getByTestId('default-avatar')).toBeInTheDocument();
        });
    });
});

describe('ThreadFooter search match', () => {
    it('shows the matching reply under the summary and opens it from there', () => {
        const onOpenMatch = jest.fn();
        render(
            <ThreadFooter
                {...baseProps}
                searchMatch={{ text: 'deploy on Thursday', query: 'deploy', onOpen: onOpenMatch }}
            />
        );

        const match = screen.getByRole('button', { name: /chat.search.matchInThread/ });
        expect(match).toHaveTextContent('chat.search.matchInThread');
        expect(match).toHaveTextContent('deploy on Thursday');
        fireEvent.click(match);
        expect(onOpenMatch).toHaveBeenCalled();
        expect(baseProps.onOpen).not.toHaveBeenCalled();
    });

    it('draws only the summary when no step matched this thread', () => {
        const { container } = render(<ThreadFooter {...baseProps} />);

        expect(container.querySelector('[data-thread-search-match]')).toBeNull();
    });
});
