export type DistributionChannel='alpha'|'beta'|'stable';
export function resolveDistributionChannel(raw:unknown):DistributionChannel{
  return raw==='alpha'||raw==='beta'?raw:'stable';
}
export const BUILD_CHANNEL=resolveDistributionChannel(import.meta.env?.VITE_FEEDMIAO_CHANNEL);
export const IS_TEST_CHANNEL=BUILD_CHANNEL!=='stable';
export const CHANNEL_LABEL=BUILD_CHANNEL==='alpha'?'Alpha':BUILD_CHANNEL==='beta'?'Beta':'Stabile';
export const CHANNEL_RELEASE_TAG=BUILD_CHANNEL==='alpha'?'alpha-v2.9.13-alpha.1':BUILD_CHANNEL==='beta'?'beta-v2.9.13-beta.1':'v2.9.13';
export const QUEST_ENABLED=IS_TEST_CHANNEL||import.meta.env?.VITE_FEEDMIAO_QUEST==='true';
// Alpha is the ONLY experimental preview of future Premium collectibles.
// A paid entitlement in production must be verified by the backend, not by a channel flag.
export const QUEST_COLLECTIBLES=BUILD_CHANNEL==='alpha';
