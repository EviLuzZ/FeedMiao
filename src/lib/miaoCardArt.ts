import {CARDS} from './miaoChest.ts';
// New 1024×1536 atlases use 4 columns × 3 rows. Crop bounds track the artwork borders.
const atlases={cyberpunk:'/miaocards/cyberpunk-preview.webp',aldila:'/miaocards/aldila.webp',magia:'/miaocards/magia.webp'} as const;
export const CARD_ATLAS_SIZE={width:1024,height:1536};
const columns=[4,260,516,772] as const;
const geometry={cyberpunk:{ys:[6,518,1030],height:493},aldila:{ys:[5,517,1029],height:502},magia:{ys:[4,516,1028],height:504}} as const;
export const CARD_CROPS=CARDS.map(c=>{
 const i=(c.number-1)%12, g=geometry[c.category];
 return {atlas:atlases[c.category],x:columns[i%4],y:g.ys[Math.floor(i/4)],width:249,height:g.height};
});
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
