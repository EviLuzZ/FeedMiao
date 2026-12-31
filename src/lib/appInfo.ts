export const APP_NAME = 'FeedMiao';
export const APP_VERSION = '2.9.19';
export const DEFAULT_GITHUB_REPO = (
  (import.meta.env?.VITE_GITHUB_REPO as string | undefined) ?? ''
).trim();

// Enabled exclusively by the isolated migration-preview build.
export const IS_MIGRATION_PREVIEW = import.meta.env?.VITE_MIGRATION_PREVIEW === 'true';

