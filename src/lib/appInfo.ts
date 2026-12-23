export const APP_NAME = 'FeedMiao';
export const APP_VERSION = '1.6.11';
export const APP_ICON_URL = '/app-icon.png';
export const DEFAULT_GITHUB_REPO = (
  (import.meta.env.VITE_GITHUB_REPO as string | undefined) ?? ''
).trim();
