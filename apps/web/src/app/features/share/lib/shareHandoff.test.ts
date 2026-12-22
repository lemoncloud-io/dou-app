import { readShareHandoff } from './shareHandoff';

describe('readShareHandoff', () => {
    it('reads the id alone, as the share sheet opens the app today', () => {
        expect(readShareHandoff('?id=abc')).toEqual({ id: 'abc', reason: null, to: [], sent: [] });
    });

    it('reads why the share sheet handed over, the rooms left and the rooms already sent to', () => {
        expect(readShareHandoff('?id=abc&why=partial&to=ch-1,ch-2&sent=self')).toEqual({
            id: 'abc',
            reason: 'partial',
            to: ['ch-1', 'ch-2'],
            sent: ['self'],
        });
    });

    it('drops a reason it does not know', () => {
        expect(readShareHandoff('?id=abc&why=later').reason).toBeNull();
    });

    it('drops malformed and repeated room ids, and caps the list', () => {
        const many = Array.from({ length: 14 }, (_, index) => `r${index}`).join(',');
        expect(readShareHandoff('?to=ch-1,,../x,ch-1,<b>').to).toEqual(['ch-1']);
        expect(readShareHandoff(`?to=${many}`).to).toHaveLength(10);
    });

    it('never offers a room again that was already sent to', () => {
        expect(readShareHandoff('?to=ch-1,ch-2&sent=ch-2').to).toEqual(['ch-1']);
    });

    it('has no id when the URL carries none', () => {
        expect(readShareHandoff('').id).toBeNull();
    });
});
