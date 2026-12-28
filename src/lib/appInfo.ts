export const APP_NAME = 'FeedMiao';
export const APP_VERSION = '2.1.1';
export const DEFAULT_GITHUB_REPO = (
  (import.meta.env?.VITE_GITHUB_REPO as string | undefined) ?? ''
).trim();
