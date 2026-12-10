import { accessLines, hasAccess, isAllApps } from './cloudGrants';

const t = (key: string): string => key;
const K = 'mypage.cloudManage.keys';

describe('cloudGrants', () => {
    it('treats only "*" with every permission as all apps', () => {
        expect(isAllApps([{ app: '*', perms: ['read', 'edit', 'delete'] }])).toBe(true);
        expect(isAllApps([{ app: '*', perms: ['read'] }])).toBe(false);
        expect(isAllApps([{ app: 'shop', perms: ['read', 'edit', 'delete'] }])).toBe(false);
    });

    it('needs app creation or at least one app to count as access', () => {
        expect(hasAccess({ canCreateApps: false, apps: [] })).toBe(false);
        expect(hasAccess({ canCreateApps: true, apps: [] })).toBe(true);
        expect(hasAccess({ canCreateApps: false, apps: [{ app: 'shop', perms: ['read'] }] })).toBe(true);
    });

    it('shows a read-only "*" key as every app with its own permissions', () => {
        expect(accessLines(t, false, { canCreateApps: false, apps: [{ app: '*', perms: ['read'] }] })).toEqual({
            createText: `${K}.access.no`,
            lines: [`${K}.access.everyApp · ${K}.perm.read`],
        });
    });
});
