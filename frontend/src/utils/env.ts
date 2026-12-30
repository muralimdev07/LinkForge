export const clientEnv = {
  apiUrl: (import.meta.env.VITE_API_URL as string | undefined)?.trim() || 'http://localhost:5000/api',
} as const;
