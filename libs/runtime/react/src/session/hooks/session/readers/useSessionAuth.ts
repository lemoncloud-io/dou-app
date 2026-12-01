import { useSyncExternalStore } from 'react';
import { readSession, subscribeSession } from '@chatic/runtime/api';

const readAuth = () => readSession().auth;

export const useSessionAuth = () => useSyncExternalStore(subscribeSession, readAuth, readAuth);
