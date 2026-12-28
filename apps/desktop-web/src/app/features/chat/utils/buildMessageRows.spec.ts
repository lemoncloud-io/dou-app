import { describe, expect, it } from 'vitest';

import type { DomainChat } from '@chatic/runtime-react';

import { buildMessageRows, type MessageViewer } from './buildMessageRows';

const VIEWER: MessageViewer = { uid: 'me', name: 'Me', cloudUid: 'me-cloud' };
const DAY = new Date('2026-08-03T10:00:00Z').getTime();

const chat = (over: Partial<DomainChat>): DomainChat =>
    ({ channelId: 'C1', createdAt: DAY, ownerId: 'ada', ...over }) as DomainChat;

const kinds = (rows: ReturnType<typeof buildMessageRows>) => rows.map(row => row.kind);
const groupsOf = (rows: ReturnType<typeof buildMessageRows>) =>
    rows.flatMap(row => (row.kind === 'group' ? [row.group] : []));

describe('buildMessageRows — a send the server dates in the next minute', () => {
    it('stays in the group it was drawn in while pending', () => {
        const first = chat({ id: 'C1:1', chatNo: 1, ownerId: 'me', createdAt: DAY, createdAtMs: DAY });
        const pending = chat({ id: 't', tempId: 't', isPending: true, ownerId: 'me', createdAtMs: DAY + 50_000 });
        const confirmed = chat({
            id: 'C1:2',
            tempId: 't',
            isPending: false,
            chatNo: 2,
            ownerId: 'me',
            createdAt: DAY + 65_000,
            createdAtMs: DAY + 65_000,
        });

        const before = groupsOf(buildMessageRows([first, pending], VIEWER));
        const after = groupsOf(buildMessageRows([first, confirmed], VIEWER));

        expect(before.map(group => group.messages.length)).toEqual([2]);
        expect(after.map(group => group.messages.length)).toEqual([2]);
    });
});

describe('buildMessageRows — system rows', () => {
    it('emits a system row carrying the chat and its resolved author', () => {
        const rows = buildMessageRows(
            [chat({ id: 'C1:1', chatNo: 1, stereo: 'system', subType: 'join' })],
            VIEWER,
            new Map([['ada', 'Ada']])
        );

        expect(kinds(rows)).toEqual(['date', 'system']);
        expect(rows[1]).toMatchObject({ kind: 'system', authorName: 'Ada' });
    });

    it('breaks an author block, so messages either side of it do not merge', () => {
        const rows = buildMessageRows(
            [
                chat({ id: 'C1:1', chatNo: 1, content: 'before' }),
                chat({ id: 'C1:2', chatNo: 2, stereo: 'system', subType: 'leave' }),
                chat({ id: 'C1:3', chatNo: 3, content: 'after' }),
            ],
            VIEWER
        );

        expect(kinds(rows)).toEqual(['date', 'group', 'system', 'group']);
    });

    it('does not anchor the unread divider — that belongs above the first real message', () => {
        const rows = buildMessageRows(
            [
                chat({ id: 'C1:5', chatNo: 5, content: 'read' }),
                chat({ id: 'C1:6', chatNo: 6, stereo: 'system', subType: 'join' }),
                chat({ id: 'C1:7', chatNo: 7, content: 'unread' }),
            ],
            VIEWER,
            undefined,
            5
        );

        expect(kinds(rows)).toEqual(['date', 'group', 'system', 'unread', 'group']);
    });

    it('falls back to an empty author name when the roster has not named them yet', () => {
        const rows = buildMessageRows([chat({ id: 'C1:1', chatNo: 1, stereo: 'system', subType: 'join' })], VIEWER);

        expect(rows[1]).toMatchObject({ kind: 'system', authorName: '' });
    });
});

describe('buildMessageRows — author avatar', () => {
    it('uses my account photo for my own messages when the row has none', () => {
        const rows = buildMessageRows(
            [
                chat({ id: 'C1:1', chatNo: 1, ownerId: 'me-cloud', content: 'mine' }),
                chat({ id: 'C1:2', chatNo: 2, ownerId: 'ada', content: 'theirs' }),
            ],
            { ...VIEWER, avatar: { kind: 'inline', src: 'data:me' } }
        );

        const groups = rows.flatMap(row => (row.kind === 'group' ? [row.group] : []));
        expect(groups[0]).toMatchObject({ isMine: true, avatar: { kind: 'inline', src: 'data:me' } });
        expect(groups[1]).toMatchObject({ isMine: false, avatar: { kind: 'none' } });
    });
});

describe('buildMessageRows — webhook sender', () => {
    const webhook = (over: Partial<DomainChat>) => chat({ stereo: 'webhook', ownerId: 'hook', ...over });

    it('marks a webhook group and names it from owner$ when the server sends it', () => {
        const rows = buildMessageRows(
            [
                webhook({
                    id: 'C1:1',
                    chatNo: 1,
                    content: 'alarm',
                    owner$: { name: 'hello-alarm' } as DomainChat['owner$'],
                }),
            ],
            VIEWER
        );

        expect(groupsOf(rows)[0]).toMatchObject({ isWebhook: true, ownerName: 'hello-alarm', namePending: false });
    });

    it('falls back to "Webhook" when owner$ is absent, even while the roster is loading', () => {
        const rows = buildMessageRows(
            [webhook({ id: 'C1:1', chatNo: 1, content: 'alarm' })],
            VIEWER,
            undefined,
            0,
            true
        );

        expect(groupsOf(rows)[0]).toMatchObject({ isWebhook: true, ownerName: 'Webhook', namePending: false });
    });

    it('keeps a person without a name on the skeleton / "Unknown" path, not the webhook label', () => {
        const loading = buildMessageRows([chat({ id: 'C1:1', chatNo: 1, content: 'hi' })], VIEWER, undefined, 0, true);
        const settled = buildMessageRows([chat({ id: 'C1:1', chatNo: 1, content: 'hi' })], VIEWER);

        expect(groupsOf(loading)[0]).toMatchObject({ isWebhook: false, namePending: true });
        expect(groupsOf(settled)[0]).toMatchObject({ isWebhook: false, ownerName: 'Unknown' });
    });

    it('never merges a webhook into a person block, even with the same ownerId', () => {
        const rows = buildMessageRows(
            [
                chat({ id: 'C1:1', chatNo: 1, ownerId: 'same', content: 'person' }),
                chat({ id: 'C1:2', chatNo: 2, ownerId: 'same', stereo: 'webhook', content: 'card' }),
                chat({ id: 'C1:3', chatNo: 3, ownerId: 'same', content: 'person again' }),
            ],
            VIEWER,
            new Map([['same', 'Sam']])
        );

        expect(groupsOf(rows).map(group => group.isWebhook)).toEqual([false, true, false]);
    });

    it('splits webhook posts that carry different sender names under one system owner', () => {
        const named = (name: string) => ({ name }) as DomainChat['owner$'];
        const rows = buildMessageRows(
            [
                webhook({ id: 'C1:1', chatNo: 1, content: 'a', owner$: named('deploy-bot') }),
                webhook({ id: 'C1:2', chatNo: 2, content: 'b', owner$: named('hello-alarm') }),
            ],
            VIEWER
        );

        expect(groupsOf(rows).map(group => group.ownerName)).toEqual(['deploy-bot', 'hello-alarm']);
    });

    it('names a webhook from owner$ or "Webhook" even when its ownerId is on the roster or has a Place nick', () => {
        const rows = buildMessageRows(
            [
                webhook({ id: 'C1:1', chatNo: 1, ownerId: 'sam', content: 'a' }),
                webhook({ id: 'C1:2', chatNo: 2, ownerId: 'sam', content: 'b' }),
            ],
            VIEWER,
            new Map([['sam', 'Sam']]),
            0,
            false,
            { sam: { nick: 'Sammy' } }
        );

        const groups = groupsOf(rows);
        expect(groups).toHaveLength(1);
        expect(groups[0]).toMatchObject({ isWebhook: true, ownerName: 'Webhook' });
        expect(groups[0].messages).toHaveLength(2);
    });

    it('never treats a webhook as mine, even when its ownerId is the viewer', () => {
        const rows = buildMessageRows(
            [
                chat({ id: 'C1:1', chatNo: 1, ownerId: 'me', content: 'read' }),
                webhook({ id: 'C1:2', chatNo: 2, ownerId: 'me-cloud', content: 'card' }),
            ],
            { ...VIEWER, avatar: { kind: 'inline', src: 'data:me' } },
            undefined,
            1
        );

        expect(kinds(rows)).toEqual(['date', 'group', 'unread', 'group']);
        expect(groupsOf(rows)[1]).toMatchObject({ isWebhook: true, isMine: false, avatar: { kind: 'none' } });
    });

    it('still merges consecutive webhook messages from one sender', () => {
        const rows = buildMessageRows(
            [webhook({ id: 'C1:1', chatNo: 1, content: 'a' }), webhook({ id: 'C1:2', chatNo: 2, content: 'b' })],
            VIEWER
        );

        expect(groupsOf(rows)).toHaveLength(1);
        expect(groupsOf(rows)[0].messages).toHaveLength(2);
    });
});

describe('buildMessageRows — time headers', () => {
    const at = (mmss: string) => new Date(`2026-08-03T10:${mmss}`).getTime();

    it('starts a new author block when the minute changes, so every message sits under its own time', () => {
        const rows = buildMessageRows(
            [
                chat({ id: 'C1:1', chatNo: 1, createdAt: at('06:10') }),
                chat({ id: 'C1:2', chatNo: 2, createdAt: at('06:50') }),
                chat({ id: 'C1:3', chatNo: 3, createdAt: at('07:05') }),
                chat({ id: 'C1:4', chatNo: 4, createdAt: at('09:00') }),
            ],
            VIEWER
        );

        expect(kinds(rows)).toEqual(['date', 'group', 'group', 'group']);
        expect(groupsOf(rows).map(group => group.messages.length)).toEqual([2, 1, 1]);
    });

    it('gives a row from an earlier minute its own block rather than hiding it under a later time', () => {
        const rows = buildMessageRows(
            [
                chat({ id: 'C1:1', chatNo: 1, createdAt: at('09:00') }),
                chat({ tempId: 't1', chatNo: 2, createdAt: at('05:00') }),
            ],
            VIEWER
        );

        expect(groupsOf(rows).map(group => group.timestamp)).toEqual([at('09:00'), at('05:00')]);
    });
});

describe('buildMessageRows — grouped join notices', () => {
    const NAMES = new Map([
        ['ada', 'Ada'],
        ['bo', 'Bo'],
        ['cy', 'Cy'],
        ['di', 'Di'],
    ]);
    const join = (no: number, ownerId: string, over: Partial<DomainChat> = {}) =>
        chat({ id: `C1:${no}`, chatNo: no, ownerId, stereo: 'system', subType: 'join', ...over });
    const systemRows = (rows: ReturnType<typeof buildMessageRows>) =>
        rows.flatMap(row => (row.kind === 'system' ? [row] : []));

    it('groups adjacent join notices into one row listing every actor', () => {
        const rows = buildMessageRows([join(1, 'ada'), join(2, 'bo'), join(3, 'cy')], VIEWER, NAMES);

        expect(kinds(rows)).toEqual(['date', 'system']);
        expect(systemRows(rows)[0].joinedNames).toEqual(['Ada', 'Bo', 'Cy']);
    });

    it('keeps the first notice key when a join is appended', () => {
        const before = buildMessageRows([join(1, 'ada'), join(2, 'bo')], VIEWER, NAMES);
        const after = buildMessageRows([join(1, 'ada'), join(2, 'bo'), join(3, 'cy')], VIEWER, NAMES);

        expect(systemRows(after)[0].key).toBe(systemRows(before)[0].key);
        expect(systemRows(after)[0].key).toBe('C1:1');
    });

    it('leaves a single join as it was', () => {
        const rows = buildMessageRows([join(1, 'ada')], VIEWER, NAMES);

        expect(systemRows(rows)[0].joinedNames).toBeUndefined();
    });

    it('does not group across a leave notice', () => {
        const rows = buildMessageRows(
            [
                join(1, 'ada'),
                chat({ id: 'C1:2', chatNo: 2, ownerId: 'bo', stereo: 'system', subType: 'leave' }),
                join(3, 'cy'),
            ],
            VIEWER,
            NAMES
        );

        expect(kinds(rows)).toEqual(['date', 'system', 'system', 'system']);
    });

    it('does not group leave notices', () => {
        const leave = (no: number, ownerId: string) =>
            chat({ id: `C1:${no}`, chatNo: no, ownerId, stereo: 'system', subType: 'leave' });
        const rows = buildMessageRows([leave(1, 'ada'), leave(2, 'bo')], VIEWER, NAMES);

        expect(kinds(rows)).toEqual(['date', 'system', 'system']);
    });

    it('does not group across a day boundary', () => {
        const nextDay = DAY + 24 * 60 * 60 * 1000;
        const rows = buildMessageRows([join(1, 'ada'), join(2, 'bo', { createdAt: nextDay })], VIEWER, NAMES);

        expect(kinds(rows)).toEqual(['date', 'system', 'date', 'system']);
    });

    it('does not group across a message', () => {
        const rows = buildMessageRows(
            [join(1, 'ada'), chat({ id: 'C1:2', chatNo: 2, ownerId: 'di', content: 'hi' }), join(3, 'bo')],
            VIEWER,
            NAMES
        );

        expect(kinds(rows)).toEqual(['date', 'system', 'group', 'system']);
    });

    it("keeps the viewer's own join in order inside a grouped run", () => {
        const rows = buildMessageRows([join(1, 'ada'), join(2, 'me'), join(3, 'bo')], VIEWER, NAMES);

        expect(kinds(rows)).toEqual(['date', 'system']);
        expect(systemRows(rows)[0].joinedNames).toEqual(['Ada', 'Me', 'Bo']);
    });

    it('leaves a join with no resolvable name ungrouped', () => {
        const rows = buildMessageRows([join(1, 'ada'), join(2, 'ghost')], VIEWER, NAMES);

        expect(kinds(rows)).toEqual(['date', 'system', 'system']);
    });
});

describe('buildMessageRows — closing day divider', () => {
    const NEXT_DAY = new Date('2026-08-04T09:00:00Z').getTime();
    const dayRows = (rows: ReturnType<typeof buildMessageRows>) =>
        rows.flatMap(row => (row.kind === 'date' ? [row.timestamp] : []));
    const build = (messages: DomainChat[], today?: number) =>
        buildMessageRows(messages, VIEWER, undefined, 0, false, {}, undefined, today);

    it("closes the feed with today's divider when the last message is from an earlier day", () => {
        const rows = build([chat({ id: 'C1:1', chatNo: 1 })], NEXT_DAY);

        expect(kinds(rows)).toEqual(['date', 'group', 'date']);
        const [first, closing] = dayRows(rows);
        expect(new Date(closing).getDate()).toBe(new Date(NEXT_DAY).getDate());
        expect(closing).toBeGreaterThan(first);
    });

    it('adds nothing when the last message is already from today', () => {
        const rows = build([chat({ id: 'C1:1', chatNo: 1 })], DAY);

        expect(kinds(rows)).toEqual(['date', 'group']);
    });

    it('adds nothing for an empty feed, or when no day is given', () => {
        expect(build([], NEXT_DAY)).toEqual([]);
        expect(kinds(build([chat({ id: 'C1:1', chatNo: 1 })]))).toEqual(['date', 'group']);
    });

    it('adds nothing in a thread, where the header carries the day', () => {
        const rows = buildMessageRows([chat({ id: 'C1:1', chatNo: 1 })], VIEWER, undefined, 0, false, {}, 0, NEXT_DAY);

        expect(rows.filter(row => row.kind === 'date')).toEqual([]);
    });
});
