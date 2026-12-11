import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { deviceStore, persistStorageOver } from '../../../storage';

interface PhoneSignInMemoryState {
    signedInWithPhone: boolean;
    rememberPhoneSignIn: () => void;
}

export const usePhoneSignInMemory = create<PhoneSignInMemoryState>()(
    persist(
        set => ({
            signedInWithPhone: false,
            rememberPhoneSignIn: () => set({ signedInWithPhone: true }),
        }),
        {
            name: 'chatic.auth.phone-sign-in',
            storage: persistStorageOver(deviceStore),
            partialize: state => ({ signedInWithPhone: state.signedInWithPhone }),
        }
    )
);
