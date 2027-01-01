import {CARD_CATEGORIES} from './miaoChest.ts';
// Coordinates are the measured visible card borders in the three 1536×1024 atlases.
const atlases={cyberpunk:'/miaocards/cyberpunk-preview.webp',aldila:'/miaocards/aldila.webp',magia:'/miaocards/magia.webp'} as const;
export const CARD_ATLAS_SIZE = {width:1536,height:1024};
const originalColumns = [14,318,621,925,1229] as const;
const newColumns = [13,318,622,926,1230] as const;
export const CARD_CROPS = CARD_CATEGORIES.flatMap(category=>Array.from({length:10},(_,i)=>({
  atlas:atlases[category.id],x:(category.id==='cyberpunk'?originalColumns:newColumns)[i%5],
  y:i<5?18:518,width:category.id==='cyberpunk'||i%5===0?294:293,height:i<5?487:491,
})));
// Convert pixel bounds to responsive CSS percentages; position percentages are
// relative to the difference between the viewport and the full background size.
export function cardArtwork(id:number){
  const c=CARD_CROPS[id-1];
  if(!c)throw new RangeError('Carta sconosciuta');
  return {
    backgroundImage:'url('+c.atlas+')',
    backgroundSize:(100*CARD_ATLAS_SIZE.width/c.width)+'% '+(100*CARD_ATLAS_SIZE.height/c.height)+'%',
    backgroundPosition:(100*c.x/(CARD_ATLAS_SIZE.width-c.width))+'% '+(100*c.y/(CARD_ATLAS_SIZE.height-c.height))+'%',
    backgroundRepeat:'no-repeat',
  } as const;
}
