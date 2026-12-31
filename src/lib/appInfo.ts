export const APP_NAME = 'FeedMiao';
export const APP_VERSION = '2.9.13';
export const DEFAULT_GITHUB_REPO = (
  (import.meta.env?.VITE_GITHUB_REPO as string | undefined) ?? ''
).trim();

// Enabled exclusively by the isolated migration-preview build.
export const IS_MIGRATION_PREVIEW = import.meta.env?.VITE_MIGRATION_PREVIEW === 'true';


export const BUILD_DISPLAY_VERSION = import.meta.env?.VITE_FEEDMIAO_PREMIUM_BETA === 'true' ? APP_VERSION+'-premium-beta.2' : APP_VERSION;
