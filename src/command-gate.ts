/** Transport-independent ONLINE building block. No sockets, auth, timers or lobby here.
 * The caller MUST resolve seat from authenticated connection, never from payload.
 * Synchronous handle() must execute serially in one room process.
 */
import {closeAuction,dispatch,withdraw,type Command,type PublicState,type State} from './engine.js';
export type {PublicState};
export type Receipt={ok:true;requestId:string;version:number;replayed:boolean}|{ok:false;code:'BAD_REQUEST'|'WRONG_GAME'|'STALE_VERSION'|'ID_REUSE'|'ILLEGAL_MOVE';version:number};
const types=new Set(['useCard','chooseCash','chooseRent','startRoll','roll','buy','auction','end','payJail','bid','pass','build','sell','mortgage','unmortgage','bankrupt','offer','counter','retract','accept','reject']);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const safe=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const keys=(v:Record<string,unknown>,allowed:string[])=>Object.keys(v).every(k=>allowed.includes(k));
export class CommandGate {
 private state:State;
 private seen=new Map<string,{fingerprint:string;version:number}>();
 constructor(private gameId:string,initial:State,private rng:()=>number,private shared=false){this.state=structuredClone(initial)}
 snapshot():PublicState{const {deck,discard,...visible}=structuredClone(this.state);return visible}
 // These methods are never selected by a network message.
 closeAuction(now:number){this.state=closeAuction(this.state,now)}
 timeout(command:Command,now?:number){this.state=dispatch(this.state,command,this.rng,now,this.shared)}
 withdraw(seat:number,now?:number){this.state=withdraw(this.state,seat,this.rng,now)}
 handle(seat:number,input:unknown,now?:number):Receipt{
  const fail=(code:Extract<Receipt,{ok:false}>['code']):Receipt=>({ok:false,code,version:this.state.version});
  if(!Number.isInteger(seat)||!this.state.players[seat])return fail('BAD_REQUEST');
  if(!object(input)||!keys(input,['gameId','requestId','expectedVersion','action'])||typeof input.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(input.requestId)||!safe(input.expectedVersion)||!object(input.action))return fail('BAD_REQUEST');
  if(input.gameId!==this.gameId)return fail('WRONG_GAME');
  const a=input.action; if(typeof a.type!=='string'||!types.has(a.type))return fail('BAD_REQUEST');
  let command:Command={type:a.type as Command['type'],actor:seat};
  if(['build','sell','mortgage','unmortgage'].includes(a.type)){if(!keys(a,['type','tile'])||!safe(a.tile)||Number(a.tile)>39)return fail('BAD_REQUEST');command.tile=Number(a.tile)}
  else if(a.type==='bid'){if(!keys(a,['type','amount'])||!safe(a.amount))return fail('BAD_REQUEST');command.amount=Number(a.amount)}
  else if(a.type==='offer'||a.type==='counter'){
   if(a.type==='counter'){
    if(!safe(a.offerId))return fail('BAD_REQUEST');
    command.offerId=Number(a.offerId);
   }
   const t=a.trade;if(!keys(a,a.type==='counter'?['type','trade','offerId']:['type','trade'])||!object(t)||!keys(t,['to','give','take','giveCash','takeCash','card'])||(t.card!==undefined&&t.card!=='give'&&t.card!=='take')||!safe(t.to)||!safe(t.giveCash)||!safe(t.takeCash)||!Array.isArray(t.give)||!Array.isArray(t.take)||t.give.length+t.take.length>40||![...t.give,...t.take].every(i=>safe(i)&&Number(i)<40))return fail('BAD_REQUEST');
   command.trade={...(t.card?{card:t.card}:{}),to:Number(t.to),give:t.give as number[],take:t.take as number[],giveCash:Number(t.giveCash),takeCash:Number(t.takeCash)};
  }else if(['accept','reject','retract'].includes(a.type)){
   if(!keys(a,['type','offerId'])||!safe(a.offerId))return fail('BAD_REQUEST');
   command.offerId=Number(a.offerId);
  }else if(!keys(a,['type']))return fail('BAD_REQUEST');
  const requestId=input.requestId,k=`${seat}:${requestId}`,fingerprint=JSON.stringify([input.expectedVersion,command]);const old=this.seen.get(k);
  if(old)return old.fingerprint===fingerprint?{ok:true,requestId,version:old.version,replayed:true}:fail('ID_REUSE');
  if(input.expectedVersion!==this.state.version)return fail('STALE_VERSION');
  try{this.state=dispatch(this.state,command,this.rng,now,this.shared)}catch{return fail('ILLEGAL_MOVE')}
  this.seen.set(k,{fingerprint,version:this.state.version});
  // Bounded receipts: an evicted exact retry still fails the version guard.
  if(this.seen.size>4096)this.seen.delete(this.seen.keys().next().value!);
  return {ok:true,requestId,version:this.state.version,replayed:false};
 }
}
