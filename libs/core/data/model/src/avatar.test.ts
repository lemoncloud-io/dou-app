import {
    avatarKey,
    avatarOf,
    draftAvatar,
    firstAvatar,
    NO_AVATAR,
    recordAvatar,
    sameAvatar,
    withoutLegacy,
} from './avatar';

const LEGACY = 'data:image/jpeg;base64,AAAA';

describe('avatarOf', () => {
    it('reads an upload id as an upload on the server the record came from, with the old field beside it', () => {
        expect(avatarOf({ cid: 'cloud-a', uploadId: '1000', legacy: LEGACY })).toEqual({
            kind: 'upload',
            cid: 'cloud-a',
            uploadId: '1000',
            legacy: LEGACY,
        });
        expect(avatarOf({ cid: 'cloud-a', uploadId: '1000', legacy: '' })).toEqual({
            kind: 'upload',
            cid: 'cloud-a',
            uploadId: '1000',
        });
    });

    it.each([
        ['an empty id', ''],
        ['a null id', null],
    ])('reads %s with an empty old field as a removed image', (_name, uploadId) => {
        expect(avatarOf({ cid: 'cloud-a', uploadId, legacy: '' })).toEqual({ kind: 'none' });
        expect(avatarOf({ cid: 'cloud-a', uploadId, legacy: null })).toEqual({ kind: 'none' });
    });

    it.each([
        ['absent', undefined],
        ['empty', ''],
        ['null', null],
    ])('draws the old field when the upload id is %s, so an old client can set a photo again', (_name, uploadId) => {
        expect(avatarOf({ cid: 'cloud-a', uploadId, legacy: LEGACY })).toEqual({ kind: 'inline', src: LEGACY });
    });

    it('has no image when neither field has a value', () => {
        expect(avatarOf({ cid: 'cloud-a' })).toEqual({ kind: 'none' });
        expect(avatarOf({ cid: 'cloud-a', legacy: '  ' })).toEqual({ kind: 'none' });
    });

    it('takes a record without a server as one of the relay', () => {
        expect(avatarOf({ uploadId: '1' })).toEqual({ kind: 'upload', cid: 'default', uploadId: '1' });
    });
});

describe('reading several records in turn', () => {
    const user = { cid: 'default', uploadId: '7', thumbnail: 'https://example.com/a.png' };

    it('takes the first record that has an image and keeps that record’s own server', () => {
        const profile = { cid: 'cloud-a', uploadId: '7' };

        expect(firstAvatar(recordAvatar(profile), recordAvatar(user))).toEqual({
            kind: 'upload',
            cid: 'cloud-a',
            uploadId: '7',
        });
    });

    it('moves on to the next record when one has no image, without mixing the two', () => {
        const removed = { cid: 'cloud-a', uploadId: '', thumbnail: '' };

        expect(firstAvatar(recordAvatar(removed), recordAvatar(user))).toEqual({
            kind: 'upload',
            cid: 'default',
            uploadId: '7',
            legacy: 'https://example.com/a.png',
        });
        expect(firstAvatar(recordAvatar(null), undefined, recordAvatar(removed))).toBe(NO_AVATAR);
    });
});

describe('telling two images apart', () => {
    it('keeps the same number on two servers as two images', () => {
        const a = avatarOf({ cid: 'cloud-a', uploadId: '7' });
        const b = avatarOf({ cid: 'cloud-b', uploadId: '7' });

        expect(avatarKey(a)).not.toBe(avatarKey(b));
        expect(sameAvatar(a, b)).toBe(false);
        expect(sameAvatar(a, avatarOf({ cid: 'cloud-a', uploadId: '7' }))).toBe(true);
        expect(sameAvatar(undefined, NO_AVATAR)).toBe(true);
    });
});

describe('withoutLegacy', () => {
    it('keeps the upload and drops the old image beside it', () => {
        const upload = avatarOf({ cid: 'cloud-a', uploadId: '7', legacy: LEGACY });
        expect(withoutLegacy(upload)).toEqual({ kind: 'upload', cid: 'cloud-a', uploadId: '7' });
        expect(withoutLegacy(avatarOf({ legacy: LEGACY }))).toEqual({ kind: 'inline', src: LEGACY });
    });
});

describe('draftAvatar', () => {
    const current = avatarOf({ cid: 'cloud-a', uploadId: '7' });

    it('shows the picked image, nothing once removed, and the saved one while untouched', () => {
        expect(draftAvatar({ dataUrl: LEGACY }, current)).toEqual({ kind: 'inline', src: LEGACY });
        expect(draftAvatar(null, current)).toBe(NO_AVATAR);
        expect(draftAvatar(undefined, current)).toBe(current);
        expect(draftAvatar(undefined, undefined)).toBe(NO_AVATAR);
    });
});
