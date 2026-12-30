import { createContext } from 'react';

export interface AppContextValue {
  appName: string;
  apiBaseUrl: string;
}

export const AppContext = createContext<AppContextValue | undefined>(undefined);
