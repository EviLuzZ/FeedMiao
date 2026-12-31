/** MiaoQuest is available in the ordinary app, never in the isolated migration rehearsal. */
export const QUEST_ENABLED=import.meta.env?.VITE_MIGRATION_PREVIEW!=='true';
