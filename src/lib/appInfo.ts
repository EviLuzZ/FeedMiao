export const APP_NAME = 'FeedMiao';
export const APP_VERSION = '2.0.7';
export const APP_ICON_URL = '/app-icon.png';
export const APP_ICON_LIGHT_URL = '/app-icon-light.png';
export const APP_ICON_DARK_URL = '/app-icon-dark.png';
export const DEFAULT_GITHUB_REPO = (
  (import.meta.env?.VITE_GITHUB_REPO as string | undefined) ?? ''
).trim();
