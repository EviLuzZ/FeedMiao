export const IS_PREMIUM_BETA=import.meta.env?.VITE_FEEDMIAO_PREMIUM_BETA==='true';
// The Quest experience can be enabled in the future stable build without enabling its collectibles.
export const QUEST_ENABLED=IS_PREMIUM_BETA||import.meta.env?.VITE_FEEDMIAO_QUEST==='true';
export const QUEST_COLLECTIBLES=IS_PREMIUM_BETA;
