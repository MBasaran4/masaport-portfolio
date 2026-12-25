import {citySlot} from './board.js';
import type {PublicState} from './engine.js';
type Landmark={key:string,name:string,size:number,base:number,isoWidth:number,topSize:number,topOffset:[number,number],iso:string,top:string};
const packedModels='__PE_MODELS__';
let modelViews:Record<string,Landmark>|undefined;
export function landmark(s:PublicState,id:number):Landmark|undefined{
 modelViews??=packedModels.startsWith('{')?JSON.parse(packedModels):{};
 return modelViews?.[s.map+':'+citySlot(s,id)];
}

// Both cameras share the true property-cell coordinate. Do not compress the
// whole edge towards its midpoint: that makes a landmark appear on a neighbour.
export function landmarkCornerNeighbor(id:number):number|null{
 return id%10===1?(id+38)%40:id%10===9?(id+2)%40:null;
}
export function landmarkPlacement(id:number,crowded=false){
 const [c,r]=id<=10?[10-id,10]:id<=20?[0,20-id]:id<=30?[id-20,0]:[10,id-30];
 const horizontal=r===0||r===10,far=(horizontal?r:c)===0,slot=horizontal?c:r;
 const corner=crowded&&(slot===1||slot===9),offset=corner?(slot===1?.37:-.37):0;
 // At the left/right vertices a symmetrical diagonal offset projects both models
 // onto the same screen column. Keep the front model on its own tile centre.
 const sideCorner=corner&&(far?slot===9:slot===1);
 const isoLane=slot+.5+(sideCorner&&!far?0:offset),flatLane=slot+.5+offset;
 const isoCurb=far?(sideCorner?1.62:corner?1.42:1.6):(sideCorner?9.75:corner?9.72:9.60),flatCurb=far?(corner?1.32:1.5):(corner?9.68:9.5);
 const place=(curb:number,lane:number):[number,number]=>horizontal?[lane,curb]:[curb,lane];
 return {tile:[c+.5,r+.5] as [number,number],horizontal,iso:place(isoCurb,isoLane),flat:place(flatCurb,flatLane)};
}
