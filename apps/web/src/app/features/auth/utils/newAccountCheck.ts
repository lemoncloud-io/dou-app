export type NewAccountCheck = 'none' | 'social' | 'qr';

export interface NewAccountCheckInput {
    offersSocial: boolean;
    offersQr: boolean;
    signedInWithPhoneBefore: boolean;
}

export const newAccountCheckFor = ({
    offersSocial,
    offersQr,
    signedInWithPhoneBefore,
}: NewAccountCheckInput): NewAccountCheck => {
    if (signedInWithPhoneBefore) return 'none';
    if (offersSocial) return 'social';
    if (offersQr) return 'qr';
    return 'none';
};
