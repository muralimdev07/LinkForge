import type { ReactNode } from 'react';
import { clientEnv } from '../utils/env';
import { AppContext, type AppContextValue } from './appContextValue';

interface AppProviderProps {
  children: ReactNode;
}

export function AppProvider({ children }: AppProviderProps) {
  const value: AppContextValue = {
    appName: 'LinkForge',
    apiBaseUrl: clientEnv.apiUrl,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
