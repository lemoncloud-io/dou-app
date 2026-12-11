import { signInMethodSlot, type IRawSlot } from '@chatic/session';

export type SessionSignInMethod = 'google' | 'apple' | 'phone' | 'email';

const METHODS: readonly SessionSignInMethod[] = ['google', 'apple', 'phone', 'email'];

type Listener = (method: SessionSignInMethod | null) => void;

export const toSignInMethod = (value: unknown): SessionSignInMethod | null => {
    const lowered = typeof value === 'string' ? value.toLowerCase() : null;
    return METHODS.find(method => method === lowered) ?? null;
};

export class SignInMethodStore {
    private readonly listeners = new Set<Listener>();

    constructor(private readonly slot: IRawSlot) {}

    read(): SessionSignInMethod | null {
        return toSignInMethod(this.slot.read());
    }

    record(method: SessionSignInMethod | null): void {
        if (this.read() === method) return;
        if (method) this.slot.write(method);
        else this.slot.clear();
        this.listeners.forEach(listener => listener(method));
    }

    clear(): void {
        this.record(null);
    }

    readonly subscribe = (listener: Listener): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };
}

export const signInMethod = new SignInMethodStore(signInMethodSlot);
