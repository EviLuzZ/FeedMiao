import type {ChestState} from './miaoChest.ts';

// Indicative prices only. No billing SDK, network, or real transaction.
export const COIN_PACKS=[
 {id:'p50',coins:50,cents:99,name:'Zampetta'},
 {id:'p120',coins:120,cents:199,name:'Borsellino'},
 {id:'p300',coins:300,cents:499,name:'Gruzzoletto'},
 {id:'p650',coins:650,cents:999,name:'Tesoretto'},
 {id:'p1400',coins:1400,cents:1999,name:'Tesoro'},
 {id:'p2200',coins:2200,cents:2999,name:'MiaoFortuna'},
] as const;
export type CoinPackId=(typeof COIN_PACKS)[number]['id'];
export const formatPackPrice=(cents:number)=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(cents/100);
export function simulateCoinPack(state:ChestState,id:CoinPackId,testMode:boolean):ChestState{
 const pack=COIN_PACKS.find(p=>p.id===id);
 if(!testMode||!pack||state.coins+pack.coins>100000)return state;
 return {...state,coins:state.coins+pack.coins};
}
