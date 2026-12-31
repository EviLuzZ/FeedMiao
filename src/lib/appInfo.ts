import {BUILD_CHANNEL,CHANNEL_LABEL,IS_TEST_CHANNEL} from './questFlags.ts';
export const APP_NAME = IS_TEST_CHANNEL?'FeedMiao '+CHANNEL_LABEL:'FeedMiao';
export const APP_VERSION = '2.9.13';
export const DEFAULT_GITHUB_REPO = (
  (import.meta.env?.VITE_GITHUB_REPO as string | undefined) ?? ''
).trim();

// Enabled exclusively by the isolated migration-preview build.
export const IS_MIGRATION_PREVIEW = import.meta.env?.VITE_MIGRATION_PREVIEW === 'true';


export const BUILD_DISPLAY_VERSION = IS_TEST_CHANNEL ? APP_VERSION+'-'+BUILD_CHANNEL+'.1' : APP_VERSION;
