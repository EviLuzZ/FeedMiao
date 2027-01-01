// Coordinates are the measured visible card borders in the original 1536×1024 atlas.
export const CARD_ATLAS = '/miaocards/cyberpunk-preview.webp';
export const CARD_ATLAS_SIZE = {width:1536,height:1024};
const columns = [14,318,621,925,1229] as const;
export const CARD_CROPS = Array.from({length:10},(_,i)=>({
  x:columns[i%5],y:i<5?18:518,width:294,height:i<5?487:491,
}));
// Convert pixel bounds to responsive CSS percentages; position percentages are
// relative to the difference between the viewport and the full background size.
export function cardArtwork(id:number){
  const c=CARD_CROPS[id-1];
  if(!c)throw new RangeError('Carta sconosciuta');
  return {
    backgroundImage:'url('+CARD_ATLAS+')',
    backgroundSize:(100*CARD_ATLAS_SIZE.width/c.width)+'% '+(100*CARD_ATLAS_SIZE.height/c.height)+'%',
    backgroundPosition:(100*c.x/(CARD_ATLAS_SIZE.width-c.width))+'% '+(100*c.y/(CARD_ATLAS_SIZE.height-c.height))+'%',
    backgroundRepeat:'no-repeat',
  } as const;
}
