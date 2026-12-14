import { useState, useEffect, useRef } from 'react';
import type { AppStateStatus } from 'react-native';
import { AppState } from 'react-native';

export const useAppState = (onChange?: (nextAppState: AppStateStatus) => void) => {
    const [appState, setAppState] = useState<AppStateStatus>(AppState.currentState);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    useEffect(() => {
        const subscription = AppState.addEventListener('change', nextAppState => {
            onChangeRef.current?.(nextAppState);
            setAppState(nextAppState);
        });

        return () => {
            subscription.remove();
        };
    }, []);

    return {
        appState,
        isForeground: appState === 'active',
        isBackground: appState === 'background',
        isInactive: appState === 'inactive',
    };
};
