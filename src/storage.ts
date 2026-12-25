import {validPawn} from './pawns.js';
import {RULES,buildingSaleValue} from './rules.js';
import {validSettings,modeLimits,isPlus,customRules,events,remainingCycles,validateTrade,mortgageValue,gameResult,validRoundLimit,validTimeLimit,remainingMs,endsCycle,lockLimits} from './engine.js';
import {BOARD,WORLD_LAYOUT} from './board.js';
import type {State,PublicState} from './engine.js';
export const SAVE_KEY='property-empire.local.save.v1';
export const PREF_KEY='property-empire.local.preferences.v1';
export type Preferences={sound:boolean;volume:number;camera:'iso'|'flat';motion:'system'|'fast'|'reduced';music:boolean;musicVolume:number;vibration:boolean;hints:boolean;textScale:number;graphics:'auto'|'low'|'high'};
export const DEFAULT_PREFS:Preferences={sound:true,volume:.27,camera:'iso',motion:'system',music:false,musicVolume:.18,vibration:false,hints:true,textScale:100,graphics:'auto'};
export type SaveFile={format:'property-empire-local';schema:1;savedAt:string;state:State};
const obj=(v:any)=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const int=(v:any,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const bool=(v:any)=>typeof v==='boolean';
const list=(v:any,test:(x:any)=>boolean)=>Array.isArray(v)&&v.every(test);
const need=(ok:unknown)=>{if(!ok)throw Error('Kayıt geçersiz veya bu sürümle uyumlu değil.');};
export function parseSave(raw:string):SaveFile{
 if(raw.length>500000)throw Error('Kayıt dosyası çok büyük.');
 const f=JSON.parse(raw),s=f?.state;
 need(obj(f)&&f.format==='property-empire-local'&&f.schema===1&&typeof f.savedAt==='string'&&Number.isFinite(Date.parse(f.savedAt))&&obj(s));
 need(Array.isArray(s.players)&&int(s.players.length,2,6));const n=s.players.length;
 const id=(x:any)=>int(x,0,n-1),owner=(x:any)=>x===null||id(x),tile=(x:any)=>int(x,0,39),property=(x:any)=>tile(x)&&BOARD[x].price>0;
 need(s.players.every((p:any,i:number)=>obj(p)&&p.id===i&&typeof p.name==='string'&&p.name.trim().length>=2&&p.name.length<=24&&int(p.cash)&&tile(p.pos)&&bool(p.jailed)&&int(p.attempts,0,RULES.jailAttemptLimit)&&bool(p.out)&&(p.pawn===undefined||validPawn(p.pawn))));
 need(s.worldLayout===undefined||(s.map==='world'&&s.worldLayout===WORLD_LAYOUT));
 need(int(s.version)&&['tr','world'].includes(s.map)&&bool(s.market)&&int(s.round,1)&&id(s.active)&&['opening','roll','buy','auction','manage','debt','choice','trade','finished'].includes(s.phase)&&bool(s.extra)&&int(s.doubles,0,RULES.doublesLimit));
 if(s.stats!==undefined){
  need(list(s.stats,row=>obj(row)&&['rentIn','rentOut','purchases','builds','trades','auctions'].every(k=>int(row[k])))&&s.stats.length===n);
 }
 need(Array.isArray(s.assets)&&s.assets.length===40&&s.assets.every((a:any,i:number)=>obj(a)&&owner(a.owner)&&int(a.level,0,RULES.maxLevel)&&bool(a.mortgaged)&&(BOARD[i].price>0||a.owner===null)&&(a.owner===null?!a.mortgaged&&a.level===0:!s.players[a.owner].out)&&(!a.mortgaged||a.level===0)&&(BOARD[i].kind==='property'||a.level===0)));
 need(list(s.dice,x=>int(x,1,6))&&[0,2].includes(s.dice.length));
 const eco=s.economy;
 let count=12;
 if(s.settings!==undefined){
  need(validSettings(s.settings)&&s.market===false&&obj(eco));
  const limits=modeLimits(s.settings);
  need(s.timeLimitMs===limits.timeLimitMs&&s.roundLimit===limits.roundLimit);
  const plus=isPlus(s.settings);
  count=plus?20:13;
  need(owner(eco.jailOwner)&&(eco.jailOwner===null||!s.players[eco.jailOwner].out));
  need(int(eco.pool)&&(customRules(s)?.park||eco.pool===0));
  if(s.phase==='opening')need(!eco.pool&&eco.jailOwner===null&&!eco.effects?.length);
  if(s.phase==='auction')need(customRules(s)?.mandatory!==false);
  const validEffect=(e:any)=>{
   if(!plus||!obj(e)||!int(e.card,13,19)||!int(e.start,1,s.round)||remainingCycles(s,e)<=0)return false;
   const rule=events[e.card];
   return rule.scope==='all'?e.target===null:rule.scope==='player'?id(e.target):
    int(e.target,1)&&BOARD.some(b=>b.group===e.target);
  };
  need(list(eco.effects,validEffect));
  const c=eco.choice;
  need(s.phase==='choice'?validEffect(c)&&events[c.card].cash&&c.start===s.round&&
   (c.card!==18||c.target===s.active)&&BOARD[s.players[s.active].pos].kind==='event'&&s.discard?.at(-1)===c.card:c===null);
 }else need(eco===undefined&&s.phase!=='choice');
 const card=(v:any)=>int(v,0,count-1);
 need(list(s.deck,card)&&list(s.discard,card));
 const cards=[...s.deck,...s.discard,...(eco&&eco.jailOwner!==null?[12]:[])];
 need(cards.length===count&&new Set(cards).size===count);
 need(list(s.log,x=>typeof x==='string'&&x.length<=1000)&&s.log.length<=200&&owner(s.winner));
 // Pre-opening saves already use seat order for play.
 const oldOrder=['order','opening','startDice','timeLimitMs','startedAtMs','lastTimeMs'].every(k=>!Object.hasOwn(s,k));
 if(oldOrder){
  s.order=s.players.map((p:State['players'][number])=>p.id);
  s.opening=null;s.startDice=[];s.timeLimitMs=s.startedAtMs=s.lastTimeMs=null;
 }
 need(list(s.order,id)&&s.order.length===n&&new Set(s.order).size===n);
 need(list(s.startDice,x=>list(x,v=>int(v,1,6))&&(x.length===0||x.length===2)));
 if(s.phase==='opening'){
  const o=s.opening;
  need(obj(o)&&list(o.groups,g=>list(g,id)&&g.length>0)&&o.groups.length<=n);
  const order=o.groups.flat();
  need(order.length===n&&order.every((v:number,i:number)=>v===s.order[i]));
  const group=o.groups.find((g:number[])=>g.length>1);
  need(group&&int(o.rolled,0,group.length-1)&&group[o.rolled]===s.active);
  need(s.startDice.length===n&&s.round===1&&!s.extra&&!s.doubles&&!s.dice.length&&!s.discard.length);
  if(s.version<n){
   need(o.groups.length===1&&o.rolled===s.version&&s.order.every((v:number,i:number)=>v===i));
   need(s.startDice.every((d:number[],i:number)=>d.length===(i<s.version?2:0)));
  }else{
   need(s.startDice.every((d:number[])=>d.length===2)&&s.version>=n+o.rolled);
   // Unrolled members of each pending group must still share their previous total.
   for(const ids of o.groups){
    const pending=ids===group?ids.slice(o.rolled):ids;
    need(new Set(pending.map((i:number)=>s.startDice[i][0]+s.startDice[i][1])).size===1);
   }
  }
  need(s.players.every((p:any)=>!p.out&&!p.jailed&&!p.pos&&p.cash===RULES.startingCash)&&s.assets.every((a:any)=>a.owner===null));
 }else{
  need(s.opening===null&&(s.startDice.length===0||(s.startDice.length===n&&s.startDice.every((d:number[])=>d.length===2))));
 }
 const legacy=!Object.hasOwn(s,'roundLimit')&&!Object.hasOwn(s,'result');
 if(legacy){s.roundLimit=null;s.result=null}
 need(s.roundLimit===null||(validRoundLimit(s.roundLimit)&&s.round<=s.roundLimit));
 need(s.timeLimitMs===null||(validTimeLimit(s.timeLimitMs)&&s.roundLimit===null));
 if(s.timeLimitMs===null||s.opening)need(s.startedAtMs===null&&s.lastTimeMs===null);
 else need(Number.isFinite(s.startedAtMs)&&s.startedAtMs>=0&&Number.isFinite(s.lastTimeMs)&&
  s.lastTimeMs>=s.startedAtMs&&s.lastTimeMs<=Number.MAX_SAFE_INTEGER-s.timeLimitMs);
 const live=s.players.filter((p:any)=>!p.out);
 if(s.phase==='finished'){
  need(s.debt===null);
  if(s.result?.unpaidBankDebt!==undefined){
   need(live.length===1&&live[0].id===s.active&&int(s.result.unpaidBankDebt,1)&&live[0].cash<s.result.unpaidBankDebt);
  }
  if(live.length>1)need((s.roundLimit===s.round||remainingMs(s,s.lastTimeMs)===0)&&endsCycle(s)&&!s.extra&&s.doubles===0);
  const expected=gameResult(s);
  if(legacy)s.result=expected;
  const r=s.result;
  need(s.winner===(expected.winners.length===1?expected.winners[0]:null));
  need(obj(r)&&r.reason===expected.reason&&r.completedRounds===expected.completedRounds);
  need(Array.isArray(r.winners)&&r.winners.length===expected.winners.length&&expected.winners.every((id,i)=>r.winners[i]===id));
  need(Array.isArray(r.standings)&&r.standings.length===n&&expected.standings.every(({id,rank,netWorth},i)=>{
   const row=r.standings[i];
   return obj(row)&&row.id===id&&row.rank===rank&&row.netWorth===netWorth;
  }));
  s.result=expected;
 }else{
  const lastDebtor=live.length===1&&s.phase==='debt'&&s.debt?.creditor===null;
  need((live.length>=2||lastDebtor)&&!s.players[s.active].out&&s.winner===null&&s.result===null);
 }
 // Imported saves are untrusted; reject inconsistent states before enabling actions.
 for(const p of s.players){need(!p.jailed||(p.pos===10&&p.attempts<=RULES.jailAttemptLimit));need(p.jailed||p.attempts===0);}
 for(const g of [...new Set(BOARD.filter(t=>t.kind==='property').map(t=>t.group))]){
  const assets=BOARD.filter(t=>t.group===g).map(t=>s.assets[t.id]);
  const dev=customRules(s)?.development;
  if(assets.some(a=>a.level>0)&&dev!=='free'){
   need(assets.every(a=>a.owner!==null&&a.owner===assets[0].owner&&!a.mortgaged));
   if(dev!=='uneven')need(Math.max(...assets.map(a=>a.level))-Math.min(...assets.map(a=>a.level))<=RULES.maxLevelGap);
  }
 }
 const a=s.auction,d=s.debt,t=s.trade;
 need(s.phase==='auction'?obj(a)&&property(a.tile)&&a.tile===s.players[s.active].pos&&s.assets[a.tile].owner===null&&int(a.bid)&&owner(a.leader)&&id(a.next)&&!s.players[a.next].out&&list(a.passed,id)&&new Set(a.passed).size===a.passed.length&&!a.passed.includes(a.next)&&a.next!==a.leader&&s.players[a.next].cash>a.bid&&(a.leader===null?a.bid===0:a.bid>0&&!a.passed.includes(a.leader)&&!s.players[a.leader].out&&s.players[a.leader].cash>=a.bid):a===null);
 need(s.phase==='debt'?obj(d)&&int(d.amount,1)&&owner(d.creditor)&&d.creditor!==s.active&&(d.creditor===null||!s.players[d.creditor].out)&&['manage','jailMove'].includes(d.resume)&&s.players[s.active].cash<d.amount:d===null);
 need(s.phase==='trade'?obj(t)&&id(t.to)&&t.to!==s.active&&!s.players[t.to].out&&list(t.give,property)&&list(t.take,property)&&new Set([...t.give,...t.take]).size===t.give.length+t.take.length&&int(t.giveCash)&&int(t.takeCash)&&t.giveCash<=s.players[s.active].cash&&t.takeCash<=s.players[t.to].cash&&t.give.every((i:number)=>s.assets[i].owner===s.active&&!s.assets[i].mortgaged)&&t.take.every((i:number)=>s.assets[i].owner===t.to&&!s.assets[i].mortgaged):t===null);
 if(s.phase==='buy')need(property(s.players[s.active].pos)&&s.assets[s.players[s.active].pos].owner===null&&s.players[s.active].cash>=BOARD[s.players[s.active].pos].price);
 if(s.phase==='debt'&&d.resume==='jailMove')need(s.players[s.active].jailed&&s.players[s.active].attempts===RULES.jailAttemptLimit&&s.dice.length===2&&s.dice[0]!==s.dice[1]&&d.amount===RULES.jailFee&&d.creditor===null);
 if(s.phase==='trade'){
  need(t.give.length+t.take.length+t.giveCash+t.takeCash>0);
  for(const i of [...t.give,...t.take])need(BOARD.filter(b=>b.group!==0&&b.group===BOARD[i].group).every(b=>s.assets[b.id].level===0));
 }
 if(s.phase==='trade'){
  need(!s.settings&&!Object.hasOwn(s,'offers')&&s.version>0);
  s.offers=[{...t,from:s.active,id:s.version}];
  s.trade=null;s.phase='manage';
 }
 if(!Object.hasOwn(s,'offers'))s.offers=[];
 need(Array.isArray(s.offers)&&s.offers.length<=5*n&&(!s.offers.length||!['opening','finished'].includes(s.phase)));
 const seen=new Set<number>(),counts=Array(n).fill(0);
 for(const offer of s.offers){
  need(obj(offer)&&Object.keys(offer).every(k=>['id','from','to','give','take','giveCash','takeCash','card'].includes(k))&&
   id(offer.from)&&int(offer.id,1,s.version)&&!seen.has(offer.id)&&++counts[offer.from]<=5);
  seen.add(offer.id);
  validateTrade(s,offer.from,offer);
 }
 lockLimits(s);
 return f as SaveFile;
}
export function encodeSave(state:State,at=new Date().toISOString()):string{return JSON.stringify({format:'property-empire-local',schema:1,savedAt:at,state});}
export function parsePreferences(raw:string|null):Preferences{
 const defaults=DEFAULT_PREFS;
 try{
  const p=JSON.parse(raw||'null');
  const volume=(v:unknown,fallback:number)=>typeof v==='number'&&v>=0&&v<=1?v:fallback;
  return {
   sound:p?.sound!==false,volume:volume(p?.volume,defaults.volume),
   camera:p?.camera==='flat'?'flat':'iso',
   motion:p?.motion==='fast'||p?.motion==='reduced'?p.motion:'system',
   music:p?.music===true,musicVolume:volume(p?.musicVolume,defaults.musicVolume),
   vibration:p?.vibration===true,hints:p?.hints!==false,
   textScale:[100,115,130].includes(p?.textScale)?p.textScale:100,
   graphics:p?.graphics==='low'||p?.graphics==='high'?p.graphics:'auto'
  };
 }catch{return {...defaults}}
}
export function portfolio(s:PublicState,id:number){const owned=BOARD.filter(t=>s.assets[t.id].owner===id);const propertyValue=owned.reduce((sum,t)=>sum+(s.assets[t.id].mortgaged?0:mortgageValue(t.id))+s.assets[t.id].level*buildingSaleValue(t.group),0);const debt=s.phase==='debt'&&s.active===id?s.debt!.amount:0;return {cash:s.players[id].cash,count:owned.length,buildings:owned.reduce((sum,t)=>sum+s.assets[t.id].level,0),mortgaged:owned.filter(t=>s.assets[t.id].mortgaged).length,propertyValue,debt,net:s.players[id].cash+propertyValue-debt};}
