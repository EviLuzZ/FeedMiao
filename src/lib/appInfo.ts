export const APP_NAME = 'FeedMiao Beta';
export const APP_VERSION = '3.1.0-beta.3';
export const DEFAULT_GITHUB_REPO = (
  (import.meta.env?.VITE_GITHUB_REPO as string | undefined) ?? ''
).trim();

// Enabled exclusively by the isolated migration-preview build.
export const IS_MIGRATION_PREVIEW = import.meta.env?.VITE_MIGRATION_PREVIEW === 'true';


export const IS_ISOLATED_BETA = true;
