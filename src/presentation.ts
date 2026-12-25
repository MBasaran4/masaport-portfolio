import {RULES} from './rules.js';
import {events,liquidationCapacity} from './engine.js';
import type {PublicState} from './engine.js';
export type RollVisual={actor:number;dice:number[];path:number[];jumpTo:number|null};
// The result of dispatch is authoritative. This is only a visual reconstruction.
export function rollVisual(before:PublicState,after:PublicState,dice:number[]):RollVisual{
 const actor=before.active,p=before.players[actor],q=after.players[actor];
 const total=dice[0]+dice[1],pair=dice[0]===dice[1];
 const triple=!p.jailed&&pair&&before.doubles+1===RULES.doublesLimit;
 const blocked=p.jailed&&!pair&&(p.attempts+1<RULES.jailAttemptLimit||after.debt?.resume==='jailMove');
 const path=triple||blocked?[]:Array.from({length:total},(_,i)=>(p.pos+i+1)%40);
 const landing=path.at(-1)??p.pos;
 return {actor,dice,path,jumpTo:landing===q.pos?null:q.pos};
}

export type DockAction={type:string;label:string;disabled?:boolean;danger?:boolean};
export type DockPlan={main?:DockAction;left:DockAction[];right:DockAction[];auction?:{min:number;max:number;presets:{value:number;disabled:boolean;label:string}[]}};
// Turn-level controls only; property and trade cards keep their own decisions.
export function turnDockPlan(s:PublicState,seat?:number,disconnected=false,canTrade=false):DockPlan{
 const plan:DockPlan={left:[],right:[]},action=(type:string,label:string,disabled=false,danger=false):DockAction=>({type,label,disabled,danger});
 if(s.phase==='finished'){
  plan.main=action('home','Ana menü');
  plan.left.push(seat===undefined?action('local-replay','Aynı oyuncularla yeniden oyna'):action('rematch','Rövanş lobisine dön'));
  if(seat===undefined)plan.right.push(action('local-reconfigure','Ayarları değiştir ve yeniden oyna'));
  return plan;
 }
 const p=s.players[s.active],au=s.auction,actor=s.phase==='auction'&&au?seat??au.next:s.active;
 if(seat!==undefined&&(disconnected||seat!==actor))return plan;
 if(s.phase==='opening')plan.main=action('startRoll','Başlangıç zarı at');
 if(s.phase==='roll'){
  plan.main=action('roll',p.jailed?'Çift zar dene':'Zar at');
  if(p.jailed){
   plan.left.push(action('payJail',RULES.jailFee+' kredi öde',p.cash<RULES.jailFee));
   if(s.economy?.jailOwner===p.id)plan.right.push(action('useCard','Hapis çıkış kartını kullan'));
  }
 }
 if(s.phase==='manage'){
  plan.main=action('end',s.extra?'Ek zar hakkını kullan':'Turu bitir');
  if(s.assets.some(a=>a.owner===(seat??s.active)))plan.left.push(action('show-properties','Mülklerim'));
  if(canTrade)plan.right.push(action('manage-trade','Takas'));
 }
 if(s.phase==='choice'&&s.economy?.choice){
  const e=events[s.economy.choice.card];
  plan.main=action('chooseRent','Kira etkisini seç');plan.left.push(action('chooseCash',e.cash+' kredi al'));
 }
 if(s.phase==='auction'&&au){
  const bidder=s.players[actor];
  if(bidder.out||au.leader===actor||au.passed.includes(actor)||bidder.cash<=au.bid)return plan;
  plan.main=action('bid','Teklif ver');
  plan.right.push(action('pass',seat===undefined?'Pas':'Kesin çekil'));
  plan.auction={min:au.bid+1,max:bidder.cash,presets:[1,5,10].map(n=>({label:'+'+n,value:Math.min(bidder.cash,au.bid+n),disabled:au.bid+n>bidder.cash}))};
 }
 if(s.phase==='debt'&&s.debt)plan.main=action('bankrupt','İflas ilan et',!liquidationCapacity(s).canBankrupt,true);
 return plan;
}
// Dice motion is a presentation-only reconstruction, never a source of randomness.
// Each rotating cube is lifted by its lowest vertex, so no corner penetrates the board.
type DieVector=[number,number,number];
type DiePoint=[number,number];
type DieCamera='iso'|'flat';
export const DICE_ROLL_MS={normal:1160,fast:410} as const;
const diceContacts=[.30,.55,.72,.84] as const;
const diceSecondDelay=.035;
// Contact synchronization for edited recordings: each die strikes at its own time.
export function diceAudioTiming(mode:'normal'|'fast'|'reduced'){
 if(mode==='reduced')return [{die:0,progress:1,ms:0,impact:0},{die:1,progress:1,ms:25,impact:0},{die:0,progress:1,ms:66,impact:2}];
 return [0,1].flatMap(die=>diceContacts.map((progress,impact)=>({die,progress,impact,ms:DICE_ROLL_MS[mode]*(die===1?diceSecondDelay+(1-diceSecondDelay)*progress:progress)}))).sort((a,b)=>a.ms-b.ms);
}
const dieHalf=16;
const diePips:Record<number,number[]>={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
const dieDot=(a:DieVector,b:DieVector)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const dieCorners:DieVector[]=[-dieHalf,dieHalf].flatMap(x=>[-dieHalf,dieHalf].flatMap(y=>[-dieHalf,dieHalf].map(z=>[x,y,z] as DieVector)));
const dieFormat=(n:number)=>n.toFixed(2);
function dieAir(t:number){
 if(t<=diceContacts[0])return 27*(1-(t/diceContacts[0])**2);
 for(const [start,end,peak] of [[diceContacts[0],diceContacts[1],17],[diceContacts[1],diceContacts[2],6.5],[diceContacts[2],diceContacts[3],2.2]])if(t<=end){const u=(t-start)/(end-start);return 4*peak*u*(1-u)}
 return 0;
}
export function dicePose(value:number,index:number,progress:number,camera:DieCamera='iso'){
 const t=Math.max(0,Math.min(1,progress)),decay=(1-t)**1.65,air=dieAir(t),direction=index===0?-1:1;
 const ax=decay*Math.PI*2*(1.25+value*.055),ay=direction*decay*Math.PI*2*(1.07+value*.043),az=direction*(.13+decay*Math.PI*1.25);
 const cx=Math.cos(ax),sx=Math.sin(ax),cy=Math.cos(ay),sy=Math.sin(ay),cz=Math.cos(az),sz=Math.sin(az);
 const rotate=([x,y,z]:DieVector):DieVector=>{const y1=y*cx-z*sx,z1=y*sx+z*cx,x2=x*cy+z1*sy,z2=-x*sy+z1*cy;return [x2*cz-y1*sz,x2*sz+y1*cz,z2]};
 const lowest=Math.min(...dieCorners.map(v=>rotate(v)[2])),lift=air-lowest;
 const gx=135+direction*(34+49*(1-t)**2.2),gy=66+(index===0?14:-6)*(1-t)**1.8;
 const view:DieVector=camera==='iso'?[.79,.79,.88]:[0,0,1],light:DieVector=[-.38,.32,.87];
 const project=(p:DieVector):DiePoint=>camera==='iso'?[gx+.88*(p[0]-p[1]),gy+.5*(p[0]+p[1])-.9*(p[2]+lift)]:[gx+p[0]*(1+air*.003),gy+p[1]*(1+air*.003)];
 const side=[1,2,3].find(n=>n!==value&&7-n!==value)!,other=[1,2,3].find(n=>n!==side&&n!==value&&7-n!==value)!;
 const faceDefs:{value:number;normal:DieVector;u:DieVector;v:DieVector}[]=[
  {value,normal:[0,0,1],u:[1,0,0],v:[0,1,0]},{value:7-value,normal:[0,0,-1],u:[1,0,0],v:[0,1,0]},
  {value:side,normal:[1,0,0],u:[0,1,0],v:[0,0,1]},{value:7-side,normal:[-1,0,0],u:[0,1,0],v:[0,0,1]},
  {value:other,normal:[0,1,0],u:[1,0,0],v:[0,0,1]},{value:7-other,normal:[0,-1,0],u:[1,0,0],v:[0,0,1]}
 ];
 const axes=faceDefs.map(f=>({...f,turned:rotate(f.normal)}));
 const top=axes.reduce((a,b)=>a.turned[2]>=b.turned[2]?a:b).value;
 const faces=axes.filter(f=>dieDot(f.turned,view)>1e-7).map(f=>{
  const at=(u:number,v:number)=>project(rotate([f.normal[0]*dieHalf+f.u[0]*u+f.v[0]*v,f.normal[1]*dieHalf+f.u[1]*u+f.v[1]*v,f.normal[2]*dieHalf+f.u[2]*u+f.v[2]*v]));
  const points=[[-dieHalf,-dieHalf],[dieHalf,-dieHalf],[dieHalf,dieHalf],[-dieHalf,dieHalf]].map(([u,v])=>at(u,v));
  const shade=Math.max(0,Math.min(1,dieDot(f.turned,light))),color='rgb('+[175+80*shade,156+83*shade,126+83*shade].map(Math.round).join(',')+')';
  const pips=diePips[f.value].map(k=>{const u=(k%3-1)*8.3,v=(Math.floor(k/3)-1)*8.3;return Array.from({length:12},(_,j)=>{const a=j*Math.PI/6;return at(u+Math.cos(a)*2.7,v+Math.sin(a)*2.7)})});
  return {value:f.value,points,pips,color,depth:dieDot(f.turned,view)};
 }).sort((a,b)=>a.depth-b.depth);
 return {air,minZ:lowest+lift,top,faces,ground:[gx,gy] as DiePoint};
}
export function diceScene(dice:number[],progress:number,camera:DieCamera='iso'){
 const poses=dice.map((value,i)=>dicePose(value,i,i===1?Math.max(0,(progress-diceSecondDelay)/(1-diceSecondDelay)):progress,camera));
 const points=(p:DiePoint[])=>p.map(q=>q.map(dieFormat).join(',')).join(' ');
 const shadows=poses.map(({air,ground:[x,y]})=>'<ellipse class="dice-contact-shadow" cx="'+dieFormat(x+4)+'" cy="'+dieFormat(y+2)+'" rx="'+dieFormat(19+air*.22)+'" ry="'+dieFormat((camera==='iso'?7:14)+air*.08)+'" fill="#061611" opacity="'+dieFormat(.53-air*.008)+'"/>').join('');
 const cubes=poses.map((p,i)=>'<g class="dice-solid" data-top-face="'+p.top+'" data-air="'+dieFormat(p.air)+'">'+p.faces.map(f=>'<polygon class="dice-plane" points="'+points(f.points)+'" fill="'+f.color+'" stroke="#a58d65" stroke-width=".8" stroke-linejoin="round"/>'+f.pips.map(q=>'<polygon class="dice-pip" points="'+points(q)+'" fill="#17372d" stroke="#7d7961" stroke-width=".35" stroke-linejoin="round"/>').join('')).join('')+'</g>').join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" class="dice-scene" viewBox="'+(camera==='iso'?'0 -24 270 118':'0 20 270 94')+'" aria-hidden="true" focusable="false">'+shadows+cubes+'</svg>';
}

// A single physical miniature hop. Position is on the board plane; lift and
// the separate contact shadow depict height, without changing the game state.
export function pawnMotionPose(progress:number,special=false,direction=1){
 const t=Math.max(0,Math.min(1,progress)),arc=4*t*(1-t);
 const travel=t*t*(3-2*t),lift=arc*(special?28:11);
 const tilt=t===0||t===1?0:direction*Math.sin(2*Math.PI*t)*(special?8:5);
 return {travel,lift,tilt,shadowScale:1+arc*.3,shadowOpacity:.52-arc*.29};
}
