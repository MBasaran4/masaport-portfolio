export const RACK_COLS=15;
export function createRack(hand){
 const slots=Array(2*RACK_COLS).fill(null);
 return syncRack(slots,hand);
}
export function syncRack(slots,hand){
 const ids=new Set(hand.map(t=>t.id)),seen=new Set();
 for(let i=0;i<slots.length;i++){
  const id=slots[i];
  if(id===null)continue;
  if(!ids.has(id)||seen.has(id)){slots[i]=null;continue}
  seen.add(id);
 }
 for(const {id} of hand){
  if(seen.has(id))continue;
  const next=slots.findLastIndex(x=>x!==null)+1;
  const i=next<slots.length?next:slots.indexOf(null);
  if(i<0)break;slots[i]=id;seen.add(id);
 }
 return slots;
}
export function shiftRack(slots,id,target){
 const from=slots.indexOf(id);
 if(id===null||from<0||!Number.isInteger(target)||target<0||target>=slots.length||from===target)return false;
 [slots[from],slots[target]]=[slots[target],slots[from]];
 return true;
}
export function tablePositions(n,viewer){
 if(n===2)return {south:viewer,north:(viewer+1)%n};
 if(n===3)return {south:viewer,east:(viewer+1)%n,west:(viewer+2)%n};
 return {south:viewer,east:(viewer+1)%n,north:(viewer+2)%n,west:(viewer+3)%n};
}