export { formatMoney } from '@chatic/subscription';

export const formatDate = (iso: string): string => iso.slice(0, 10).replace(/-/g, '.');
