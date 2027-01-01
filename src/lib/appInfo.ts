export const APP_NAME = 'FeedMiao';
export const APP_VERSION = '3.1.0-alpha.3';
export const DEFAULT_GITHUB_REPO = (
  (import.meta.env?.VITE_GITHUB_REPO as string | undefined) ?? ''
).trim();

// Enabled exclusively by the isolated migration-preview build.
export const IS_MIGRATION_PREVIEW = import.meta.env?.VITE_MIGRATION_PREVIEW === 'true';


// The experimental APK must never update or write to the production account.
export const IS_ALPHA_PREVIEW = import.meta.env?.VITE_ALPHA_PREVIEW === 'true' || ((import.meta.env?.DEV === true || import.meta.env?.PROD === true) && APP_VERSION.includes('-alpha.'));
