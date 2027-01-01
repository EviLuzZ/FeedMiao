/** Ephemeral MiaoQuest sandbox. Nothing here accesses storage, ads, accounts or networking. */
import {addQuestRead,blankQuest,claimReadyQuests,levelOf,MAX_QUEST_LEVEL,normalizeNickname,setQuestProfile,threshold,totalXP,validNickname,type QuestState} from './miaoQuest.ts';
import {blankChest,type ChestState} from './miaoChest.ts';

export type QuestSandbox={baseLevel:number;quest:QuestState;chest:ChestState;sequence:number};
export function createQuestSandbox():QuestSandbox {
 return {baseLevel:1,quest:setQuestProfile(blankQuest(),'Miao Test'),chest:{...blankChest(),fragments:1000},sequence:0};
}
export function sandboxXP(s:QuestSandbox){return threshold(s.baseLevel)+totalXP(s.quest);}
export function sandboxLevel(s:QuestSandbox){return levelOf(sandboxXP(s));}
export function setSandboxLevel(s:QuestSandbox,value:number):QuestSandbox{
 const baseLevel=Math.max(1,Math.min(MAX_QUEST_LEVEL,Math.floor(value)||1));
 // Levels can be replayed independently; keep the disposable album, discard simulated XP.
 return {...s,baseLevel,quest:setQuestProfile(blankQuest(),s.quest.profile?.nickname||'Miao Test'),sequence:0};
}
export function setSandboxProfile(s:QuestSandbox,nick:string,avatar?:number):QuestSandbox{
 const nickname=normalizeNickname(nick);if(!validNickname(nickname))return s;
 const selected=Math.max(0,Math.min(sandboxLevel(s),Math.floor(avatar??s.quest.profile?.avatar??0)||0));
 return {...s,quest:{...s.quest,profile:{nickname,avatar:selected,updatedAt:Date.now()}}};
}
export function simulateSandboxReads(s:QuestSandbox,now=new Date()):QuestSandbox{
 let quest=s.quest;
 for(let i=0;i<5;i++){
  const n=s.sequence+i;
  quest=addQuestRead(quest,'test-article-'+n,'test-source-'+n,120,now);
 }
 return {...s,quest:claimReadyQuests(quest,now),sequence:s.sequence+5};
}
export function addSandboxFragments(s:QuestSandbox):QuestSandbox{
 return {...s,chest:{...s.chest,fragments:Math.min(100000,s.chest.fragments+1000)}};
}
