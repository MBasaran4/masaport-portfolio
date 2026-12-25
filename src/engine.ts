import {validPawn,defaultPawn,type PawnModel} from './pawns.js';
import {RULES,buildingSaleValue,upgradeCost} from './rules.js';
import {BOARD,groupName,WORLD_LAYOUT,citySlot} from './board.js';
export {BOARD};
export type Settings={mode:'classic'|'plus'|'quick'}|{
 mode:'custom';base:'classic'|'plus';mandatory:boolean;development:'standard'|'uneven'|'free';
 park:boolean;roundLimit?:number;timeLimitMs?:number
};
export function validSettings(x:any):x is Settings{
 if(!x||typeof x!=='object'||Array.isArray(x))return false;
 if(x.mode!=='custom')return ['classic','plus','quick'].includes(x.mode)&&Object.keys(x).length===1;
 return Object.keys(x).every(k=>['mode','base','mandatory','development','park','roundLimit','timeLimitMs'].includes(k))&&
  ['classic','plus'].includes(x.base)&&typeof x.mandatory==='boolean'&&typeof x.park==='boolean'&&
  ['standard','uneven','free'].includes(x.development)&&
  (x.roundLimit===undefined||validRoundLimit(x.roundLimit))&&
  (x.timeLimitMs===undefined||validTimeLimit(x.timeLimitMs)&&x.roundLimit===undefined);
}
export function modeLimits(x:Settings){
 return {timeLimitMs:x.mode==='quick'?45*60000:x.mode==='custom'?x.timeLimitMs??null:null,
  roundLimit:x.mode==='custom'?x.roundLimit??null:null};
}
export const isPlus=(x:Settings)=>x.mode==='plus'||x.mode==='custom'&&x.base==='plus';
export const customRules=(s:PublicState)=>s.settings?.mode==='custom'?s.settings:undefined;
type Effect={card:number;target:number|null;start:number};
type Economy={effects:Effect[];choice:Effect|null;jailOwner:number|null;pool:number};
type EventRule={label:string;scope:'all'|'group'|'player';percent:number;cycles:number;cash?:number};
export const events:Record<number,EventRule>={
 13:{label:'Genel piyasa canlanması',scope:'all',percent:10,cycles:2},
 14:{label:'Genel piyasa durgunluğu',scope:'all',percent:-10,cycles:2},
 15:{label:'Bölgesel yatırım hareketliliği',scope:'group',percent:20,cycles:1},
 16:{label:'Bölgesel talep düşüşü',scope:'group',percent:-20,cycles:1},
 17:{label:'İşletme avantajı',scope:'player',percent:10,cycles:3},
 18:{label:'Yatırım fırsatı',scope:'player',percent:10,cycles:2,cash:60},
 19:{label:'Yerel destek programı',scope:'group',percent:15,cycles:1,cash:40}
};
export function remainingCycles(s:PublicState,e:Effect){
 return events[e.card].cycles-Math.max(0,s.round-e.start-1);
}
export function rentPercent(s:PublicState,id:number){
 if(!s.economy)return BOARD[id].kind==='property'?marketPercent(s):100;
 let effect=0;
 for(const e of s.economy.effects){
  const rule=events[e.card];
  if(remainingCycles(s,e)>0&&(rule.scope==='all'||e.target===(rule.scope==='group'?BOARD[id].group:s.assets[id].owner)))effect+=rule.percent;
 }
 return 100+Math.max(-40,Math.min(40,effect));
}
function logCityEvent(s:State,summary:string){
 log(s,'Şehir gündemi: '+summary+' · '+p(s).name);
}
function drawSpecial(s:State,card:number,rng:()=>number,leaving:boolean){
 const eco=s.economy!;
 if(card===12){
  eco.jailOwner=s.active;
  logCityEvent(s,'Hapis çıkış kartı · Gözaltında kullanabilirsin · Çıkış kartı kazandın');
  return;
 }
 s.discard.push(card);
 const rule=events[card];

 const groups=[...new Set(BOARD.map(t=>t.group).filter(Boolean))];
 const owned=groups.filter(g=>BOARD.some(t=>t.group===g&&s.assets[t.id].owner===s.active));
 const pool=card===19&&owned.length?owned:groups;
 const target=rule.scope==='all'?null:rule.scope==='player'?s.active:pool[Math.floor(rng()*pool.length)];
 const e={card,target,start:s.round};
 const scope=rule.scope==='all'?'Tüm gruplar':rule.scope==='group'?groupName(s,target!):'Kendi mülklerin';
 const bonus=(rule.percent>0?'+':'−')+'%'+Math.abs(rule.percent)+' kira';
 logCityEvent(s,rule.label+' · '+scope+', '+rule.cycles+' tam döngü · '+(rule.cash&&leaving?'Seçim atlandı':rule.cash?rule.cash+' k veya '+bonus:bonus));
 if(!rule.cash)eco.effects.push(e);
 else if(!leaving){eco.choice=e;s.phase='choice'}
}
function releaseCard(s:State,id:number,to:number|null=null){
 if(s.economy?.jailOwner!==id)return;
 s.economy.jailOwner=to;
 if(to===null)s.discard.push(12);
}
export type Phase='opening'|'roll'|'buy'|'auction'|'manage'|'choice'|'debt'|'finished';
export type Player={id:number;name:string;cash:number;pos:number;jailed:boolean;attempts:number;out:boolean;pawn?:PawnModel};
export type Asset={owner:number|null;level:number;mortgaged:boolean};
export type Auction={tile:number;bid:number;leader:number|null;passed:number[];next:number};
export type Debt={amount:number;creditor:number|null;resume:'manage'|'jailMove'};
export type Trade={card?:'give'|'take';to:number;give:number[];take:number[];giveCash:number;takeCash:number};
export type Offer=Trade&{from:number;id:number};
export type Standing={id:number;netWorth:number;rank:number|null};
export type GameResult={
 reason:'cancelled'|'timeLimit'|'lastPlayer'|'roundLimit'|'noPlayers';
 winners:number[];
 standings:Standing[];
 completedRounds:number;
 unpaidBankDebt?:number;
};
export type Opening={groups:number[][];rolled:number};
type MatchClock={readonly timeLimitMs:number|null;startedAtMs:number|null;lastTimeMs:number|null};
export type PlayerStats={rentIn:number;rentOut:number;purchases:number;builds:number;trades:number;auctions:number};
export const emptyStats=():PlayerStats=>({rentIn:0,rentOut:0,purchases:0,builds:0,trades:0,auctions:0});
function countStat(s:State,id:number,key:keyof PlayerStats,amount=1){
 if(s.stats)s.stats[id][key]+=amount;
}
export type State=MatchClock&{stats?:PlayerStats[];readonly settings?:Settings;economy?:Economy;order:number[];opening:Opening|null;startDice:number[][];version:number;map:'tr'|'world';worldLayout?:number;market:boolean;round:number;readonly roundLimit:number|null;result:GameResult|null;active:number;phase:Phase;players:Player[];assets:Asset[];dice:number[];doubles:number;extra:boolean;deck:number[];discard:number[];auction:Auction|null;debt:Debt|null;trade:null;offers:Offer[];winner:number|null;log:string[]};
export type PublicState=Omit<State,'deck'|'discard'>;
export type Command={type:'chooseCash'|'chooseRent'|'useCard'|'startRoll'|'roll'|'buy'|'auction'|'end'|'payJail'|'bid'|'pass'|'build'|'sell'|'mortgage'|'unmortgage'|'bankrupt'|'offer'|'counter'|'retract'|'accept'|'reject';actor:number;tile?:number;amount?:number;offerId?:number;trade?:Trade};
const labels=['İhracat başarısı','Enerji desteği','Şehir festivali','Başarılı ihale','Altyapı arızası','Denetim masrafı','Sigorta primi','Bakım zorunluluğu','Yenilik teşviki','Dönüş bileti','Ruhsat sorunu','Hizmet kesintisi'];
function check(ok:unknown,msg:string):asserts ok {if(!ok)throw Error(msg)}
function shuffle<T>(a:T[],rng:()=>number){for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
export const validRoundLimit=(value:unknown):value is number=>
 typeof value==='number'&&Number.isSafeInteger(value)&&value>0;

// structuredClone ve JSON geri yükleme, salt okunur alan tanımını korumaz.
export function lockLimits(s:State):State{
 if(s.settings)Object.defineProperty(s,'settings',{value:Object.freeze(s.settings),writable:false,configurable:false});
 Object.defineProperty(s,'timeLimitMs',{writable:false,configurable:false});
 return Object.defineProperty(s,'roundLimit',{writable:false,configurable:false});
}
// Leave room for an epoch-based start time without overflowing safe integer arithmetic.
export const validTimeLimit=(v:unknown):v is number=>validRoundLimit(v)&&v<=Math.floor(Number.MAX_SAFE_INTEGER/2);
export function remainingMs(s:MatchClock,now:number){
 if(s.timeLimitMs===null||s.startedAtMs===null)return null;
 return Math.max(0,s.timeLimitMs-(Math.max(now,s.lastTimeMs!)-s.startedAtMs));
}
function observeTime(s:State,now?:number){
 if(s.timeLimitMs===null||s.opening)return;
 check(typeof now==='number'&&Number.isFinite(now)&&now>=0&&now<=Number.MAX_SAFE_INTEGER-s.timeLimitMs,'Geçersiz maç saati');
 s.lastTimeMs=Math.max(s.lastTimeMs??0,now);
 s.startedAtMs??=s.lastTimeMs;
}
function throwPair(rng:()=>number){
 const d=[1+Math.floor(rng()*6),1+Math.floor(rng()*6)];
 check(d.every(x=>x>=1&&x<=6&&Number.isInteger(x)),'Geçersiz zar kaynağı');
 return d;
}
function startRoll(s:State,rng:()=>number,now?:number){
 const opening=s.opening!;
 const index=opening.groups.findIndex(group=>group.length>1);
 const group=opening.groups[index];
 s.startDice[s.active]=throwPair(rng);
 if(++opening.rolled<group.length){
  s.active=group[opening.rolled];
  return;
 }
 // Only split this interval. Other ties and all settled positions stay in place.
 resolveOpening(s,now);
}
function resolveOpening(s:State,now?:number){
 const opening=s.opening!;
 const index=opening.groups.findIndex(g=>g.length>1);
 const group=opening.groups[index];
 if(group&&opening.rolled===group.length){
 const buckets=new Map<number,number[]>();
 for(const id of group){
  const [a,b]=s.startDice[id],total=a+b;
  if(!buckets.has(total))buckets.set(total,[]);
  buckets.get(total)!.push(id);
 }
 const sorted=[...buckets.keys()].sort((a,b)=>b-a).map(total=>buckets.get(total)!);
 opening.groups.splice(index,1,...sorted);
 }
 opening.rolled=0;
 s.order=opening.groups.flat();
 const tied=opening.groups.find(g=>g.length>1);
 if(tied){s.active=tied[0];return}
 s.opening=null;s.active=s.order[0];s.phase='roll';
 observeTime(s,now);
 log(s,'Başlangıç sırası: '+s.order.map(id=>s.players[id].name).join(' → '));
}
export function createGame(names:string[],map:'tr'|'world'='tr',market:boolean|Settings=true,rng=Math.random,roundLimit?:number,timeLimitMs?:number,pawns?:readonly PawnModel[]):State{
 let extra:Pick<State,'settings'|'economy'>={};
 let count=12;
 if(typeof market!=='boolean'){
  check(validSettings(market)&&roundLimit===undefined&&timeLimitMs===undefined,'Geçersiz mod ayarları');
  const limits=modeLimits(market);
  roundLimit=limits.roundLimit??undefined;timeLimitMs=limits.timeLimitMs??undefined;
  count=isPlus(market)?20:13;
  extra={settings:{...market},economy:{effects:[],choice:null,jailOwner:null,pool:0}};
  market=false;
 }
 check(timeLimitMs===undefined||(validTimeLimit(timeLimitMs)&&roundLimit===undefined),'Geçersiz maç süresi veya birden fazla sınır');
 check(roundLimit===undefined||validRoundLimit(roundLimit),'Geçersiz tur sınırı');
 check(names.length>=2&&names.length<=6,'2–6 oyuncu gerekli');check(names.every(n=>typeof n==='string'&&n.trim().length>=2&&n.trim().length<=24),'İsimler 2–24 karakter olmalı');check(map==='tr'||map==='world','Geçersiz harita');
 check(pawns===undefined||(Array.isArray(pawns)&&pawns.length===names.length&&pawns.every(validPawn)),'Geçersiz piyon seçimi');
 const players=names.map((name,id)=>({id,name:name.trim(),pawn:pawns?.[id]??defaultPawn(id),cash:RULES.startingCash,pos:0,jailed:false,attempts:0,out:false}));
 const order=players.map(p=>p.id);
 return lockLimits({...extra,stats:players.map(emptyStats),order,opening:{groups:[[...order]],rolled:0},startDice:names.map(()=>[]),timeLimitMs:timeLimitMs??null,startedAtMs:null,lastTimeMs:null,version:0,map,...(map==='world'?{worldLayout:WORLD_LAYOUT}:{}),market,round:1,roundLimit:roundLimit??null,result:null,active:0,phase:'opening',players,assets:BOARD.map(()=>({owner:null,level:0,mortgaged:false})),dice:[],doubles:0,extra:false,deck:shuffle(Array.from({length:count},(_,i)=>i),rng),discard:[],auction:null,debt:null,trade:null,offers:[],winner:null,log:['Oyun başladı.']});
}
const group=(id:number)=>BOARD.filter(t=>t.group!==0&&t.group===BOARD[id].group).map(t=>t.id);
const complete=(s:PublicState,id:number)=>group(id).every(i=>s.assets[i].owner===s.assets[id].owner&&!s.assets[i].mortgaged);
export const tileName=(s:PublicState,id:number)=>BOARD[citySlot(s,id)][s.map];
export const marketPercent=(s:PublicState)=>s.market?RULES.marketRates[Math.floor((s.round-1)/RULES.roundsPerRate)%RULES.marketRates.length]:100;
export function rent(s:PublicState,id:number):number{
 const t=BOARD[id],a=s.assets[id];
 if(a.owner===null||a.mortgaged)return 0;
 if(t.kind==='property'){
  const multiplier=a.level===0&&complete(s,id)?RULES.fullGroupMultiplier:RULES.rentByLevel[a.level];
  return Math.floor(t.rent*multiplier*rentPercent(s,id)/100);
 }
 const n=BOARD.filter(x=>x.kind===t.kind&&s.assets[x.id].owner===a.owner&&!s.assets[x.id].mortgaged).length;
 if(t.kind==='transport')return Math.floor(RULES.transportRent[n]*rentPercent(s,id)/100);
 if(t.kind==='utility')return Math.floor(s.dice.reduce((a,b)=>a+b,0)*RULES.utilityMultipliers[n]*rentPercent(s,id)/100);
 return 0;
}
export const mortgageValue=(id:number)=>Math.floor(BOARD[id].price*RULES.mortgagePercent/100);
export const releaseCost=(id:number)=>Math.ceil(mortgageValue(id)*(100+RULES.releaseSurchargePercent)/100);
const p=(s:PublicState)=>s.players[s.active];
const log=(s:State,m:string)=>{s.log.push(m);if(s.log.length>200)s.log.shift()};
export function netWorth(s:PublicState,id:number):number{
 const debt=s.active!==id?0:s.debt?.amount??s.result?.unpaidBankDebt??0;
 return BOARD.reduce((total,t)=>{
  const asset=s.assets[t.id];
  if(asset.owner!==id)return total;
  return total+t.price+asset.level*buildingSaleValue(t.group)-(asset.mortgaged?releaseCost(t.id):0);
 },s.players[id].cash-debt);
}

// Aynı hesap, kayıt yüklerken de sonuç verisini doğrular.
export function gameResult(s:PublicState):GameResult{
 const live=s.players.filter(x=>!x.out);
 const reason=live.length===0?'noPlayers':live.length===1?'lastPlayer':s.timeLimitMs!==null?'timeLimit':'roundLimit';
 const standings:Standing[]=s.players.map(({id})=>({id,netWorth:netWorth(s,id),rank:null}));
 standings.sort((a,b)=>Number(s.players[a.id].out)-Number(s.players[b.id].out)||b.netWorth-a.netWorth||a.id-b.id);
 for(let i=0;i<live.length;i++){
  const row=standings[i];
  row.rank=i>0&&row.netWorth===standings[i-1].netWorth?standings[i-1].rank:i+1;
 }
 const winners=standings.filter(row=>row.rank===1).map(row=>row.id);
 // Son oyuncu erken kazandığında yalnızca tamamlanan döngüleri say.
 const completed=reason==='roundLimit'||reason==='timeLimit'||(s.players[s.active].out&&endsCycle(s));
 // Eski tamamlanmış şema 1 sonuçlarında açık banka borcu bulunabilir.
 const unpaidBankDebt=s.result?.unpaidBankDebt;
 return {reason,winners,standings,completedRounds:completed?s.round:s.round-1,
  ...(unpaidBankDebt===undefined?{}:{unpaidBankDebt})};
}

function finishCheck(s:State,atLimit=false){
 if(s.result)return true;
 if(s.debt)return false;
 const live=s.players.filter(x=>!x.out);
 if(live.length>1&&!atLimit)return false;
 s.result=gameResult(s);
 s.phase='finished';
 if(s.economy)s.economy.choice=null;
 s.auction=null;s.debt=null;
 const winners=s.result.winners;
 s.winner=winners.length===1?winners[0]:null;
 log(s,winners.length?winners.map(id=>s.players[id].name).join(', ')+(winners.length===1?' kazandı!':' birlikte kazandı!'):'Sonuçsuz oyun.');
 return true;
}
export function endsCycle(s:PublicState){
 return s.order.slice(s.order.indexOf(s.active)+1).every(id=>s.players[id].out);
}
function advance(s:State){
 s.extra=false;s.doubles=0;
 // Son etkin koltuktan sonra, elenen koltukları saymadan döngüyü kapat.
 const wraps=endsCycle(s);
 if(finishCheck(s,wraps&&(s.round===s.roundLimit||remainingMs(s,s.lastTimeMs??0)===0)))return;
 if(wraps){s.round++;if(s.economy)s.economy.effects=s.economy.effects.filter(e=>remainingCycles(s,e)>0)}
 let cursor=s.order.indexOf(s.active);
 do{cursor=(cursor+1)%s.order.length;s.active=s.order[cursor]}while(p(s).out);
 s.phase='roll';s.dice=[];
 log(s,`Sıra ${p(s).name} — masa turu ${s.round}`);
}
function jail(s:State,leaving=false){p(s).pos=10;p(s).jailed=true;p(s).attempts=0;log(s,`${p(s).name} gözaltında.`);if(!leaving)advance(s)}
function transfer(s:State,amount:number,creditor:number|null){p(s).cash-=amount;if(creditor===null&&customRules(s)?.park&&BOARD[p(s).pos].kind==='tax')s.economy!.pool+=amount;if(creditor!==null){
 s.players[creditor].cash+=amount;
 countStat(s,creditor,'rentIn',amount);
 countStat(s,s.active,'rentOut',amount);
 }log(s,`${p(s).name} ${amount} kredi ödedi.`)}
function resume(s:State,where:Debt['resume'],rng:()=>number,leaving=false){s.phase='manage';if(where==='jailMove'){p(s).jailed=false;p(s).attempts=0;move(s,s.dice[0]+s.dice[1],rng,leaving)}}
function charge(s:State,amount:number,creditor:number|null,rng:()=>number,where:Debt['resume']='manage'){if(p(s).cash>=amount){transfer(s,amount,creditor);resume(s,where,rng)}else{s.debt={amount,creditor,resume:where};s.phase='debt';log(s,`${p(s).name}: ${amount} kredi borç.`)}}
function settleDebt(s:State,rng:()=>number,leaving=false){const d=s.debt;if(d&&p(s).cash>=d.amount){s.debt=null;transfer(s,d.amount,d.creditor);resume(s,d.resume,rng,leaving)}}
function event(s:State,rng:()=>number,leaving:boolean){if(!s.deck.length){s.deck=shuffle(s.discard.splice(0),rng)}const c=s.deck.pop()!;s.phase='manage';if(c>=12)return drawSpecial(s,c,rng,leaving);s.discard.push(c);
 const cash=p(s).cash;
 const title=labels[c]+' · ';
 if(c===10)logCityEvent(s,title+'Gözaltına gönderildin · '+tileName(s,10));
 const owned=BOARD.filter(t=>s.assets[t.id].owner===s.active);if(c<4)p(s).cash+=[100,60,80,120][c];else if(c<7)charge(s,[80,60,100][c-4],null,rng);else if(c===7)charge(s,Math.min(180,15*owned.reduce((n,t)=>n+s.assets[t.id].level,0)),null,rng);else if(c===8)p(s).cash+=Math.min(100,10*owned.filter(t=>t.kind==='property').length);else if(c===9){p(s).pos=0;p(s).cash+=RULES.startIncome}else if(c===10)jail(s,leaving);else charge(s,25*owned.filter(t=>['transport','utility'].includes(t.kind)&&!s.assets[t.id].mortgaged).length,null,rng)
 if(c===10)return;
 const delta=s.debt?-s.debt.amount:p(s).cash-cash;
 const note=c===9?'Başlangıca döndün':s.debt?'Ödeme bekliyor':c===7?'Bina bakım gideri':c===8?'Şehir mülkü desteği':c===11?'Ulaşım ve hizmet gideri':delta>0?'Kasana para eklendi':'Kasandan ödeme yapıldı';
 logCityEvent(s,title+note+' · '+(delta>0?'+':delta<0?'−':'')+Math.abs(delta)+' k');
}
function move(s:State,steps:number,rng:()=>number,leaving=false){const pl=p(s);if(pl.pos+steps>=40){pl.cash+=RULES.startIncome;log(s,`${pl.name} başlangıç ödülü aldı.`)}pl.pos=(pl.pos+steps)%40;const t=BOARD[pl.pos],a=s.assets[t.id];if(t.kind!=='event')log(s,`${pl.name} → ${tileName(s,t.id)}`);s.phase='manage';if(t.id===20&&customRules(s)?.park){const eco=s.economy!;pl.cash+=eco.pool;log(s,'Park ödülü '+eco.pool+' kredi.');eco.pool=0}else if(t.id===30)jail(s,leaving);else if(t.kind==='event')event(s,rng,leaving);else if(t.kind==='tax')charge(s,t.rent,null,rng);else if(t.price){if(a.owner===null){if(pl.cash>=t.price)s.phase='buy';else openAuction(s)}else if(a.owner!==s.active)charge(s,rent(s,t.id),a.owner,rng)}}
function openAuction(s:State){if(customRules(s)?.mandatory===false){s.phase='manage';return}s.phase='auction';s.auction={tile:p(s).pos,bid:0,leader:null,passed:s.players.filter(x=>x.out||x.cash<1).map(x=>x.id),next:s.active};nextBid(s,true)}
function settleAuction(s:State){
 const a=s.auction!;
 if(a.leader!==null){countStat(s,a.leader,'auctions');s.players[a.leader].cash-=a.bid;s.assets[a.tile].owner=a.leader;log(s,`${s.players[a.leader].name} ${tileName(s,a.tile)} mülkünü ${a.bid} krediye aldı.`)}else log(s,'Müzayede teklifsiz kapandı.');s.auction=null;s.phase='manage';
}
// Only the trusted room clock may close an open bidding window.
export function closeAuction(original:State,now:number){
 const s=structuredClone(original);
 check(s.phase==='auction'&&s.auction,'Müzayede kapalı.');
 observeTime(s,now);
 settleAuction(s);
 refreshOffers(s,original);
 s.version++;
 return lockLimits(s);
}
function nextBid(s:State,initial=false){const a=s.auction!;const eligible=s.players.filter(x=>!x.out&&!a.passed.includes(x.id)&&x.id!==a.leader&&x.cash>a.bid);if(!eligible.length){settleAuction(s);return}for(let n=initial?0:1;n<=s.players.length;n++){const i=s.order[(s.order.indexOf(a.next)+n)%s.order.length];if(eligible.some(x=>x.id===i)){a.next=i;return}}}
function validTile(id:unknown):asserts id is number{check(typeof id==='number'&&Number.isInteger(id)&&id>=0&&id<40&&BOARD[id].price>0,'Geçersiz mülk')}
export function canChange(s:PublicState,id:number,delta:number){const a=s.assets[id],g=group(id);if(a.owner!==s.active||!g.length||a.level+delta<0||a.level+delta>RULES.maxLevel)return false;const dev=customRules(s)?.development;
 if(delta>0&&((dev==='free'?a.mortgaged:!complete(s,id))||p(s).cash<upgradeCost(BOARD[id].group,a.level+delta)))return false;if(dev==='free'||dev==='uneven')return true;
 const levels=g.map(i=>s.assets[i].level+(i===id?delta:0));return Math.max(...levels)-Math.min(...levels)<=RULES.maxLevelGap}
export function canMortgage(s:PublicState,id:number){const a=s.assets[id];return BOARD[id].price>0&&a.owner===s.active&&!a.mortgaged&&(customRules(s)?.development==='free'?a.level===0:group(id).every(i=>s.assets[i].level===0))}
// Binalar en yüksek yasal seviyeden satıldıkça grup ipoteğe açılır.
function nextSale(s:PublicState){
 return BOARD.filter(t=>s.assets[t.id].level>0&&canChange(s,t.id,-1))
  .sort((a,b)=>s.assets[b.id].level-s.assets[a.id].level||a.id-b.id)[0];
}
export function liquidationCapacity(s:PublicState){
 const cash=p(s).cash,debt=s.debt?.amount??0;
 const view={...s,assets:s.assets.map(a=>({...a}))};
 let buildingSales=0,mortgages=0;
 for(let t=nextSale(view);t;t=nextSale(view)){
  view.assets[t.id].level--;
  buildingSales+=buildingSaleValue(t.group);
 }
 for(const t of BOARD)if(canMortgage(view,t.id))mortgages+=mortgageValue(t.id);
 const maximum=cash+buildingSales+mortgages;
 const uncovered=Math.max(0,debt-maximum);
 return {cash,debt,shortfall:Math.max(0,debt-cash),buildingSales,mortgages,maximum,uncovered,
  canBankrupt:s.phase==='debt'&&uncovered>0};
}

export function debtOptions(s:PublicState){
 if(s.phase!=='debt')return [];
 return BOARD.filter(t=>s.assets[t.id].owner===s.active).map(t=>{
  const asset=s.assets[t.id];
  const sale=asset.level>0;
  const type=sale?'sell' as const:'mortgage' as const;
  const value=sale?buildingSaleValue(t.group):mortgageValue(t.id);
  const allowed=sale?canChange(s,t.id,-1):canMortgage(s,t.id);
  const reason=allowed?'':sale?'Önce gruptaki daha yüksek binadan satın.':
   asset.mortgaged?'Zaten ipotekli.':'Önce gruptaki tüm binaları satın.';
  return {tile:t.id,type,value,reason};
 });
}

// İflas bütün yasal kaynakları tüketir. Alacaklı tek seferde tahsil eder.
function bankruptcy(s:State){
 const d=s.debt,capacity=liquidationCapacity(s);
 check(d&&Number.isSafeInteger(d.amount)&&capacity.canBankrupt,'Borç karşılanabiliyorsa iflas edilemez.');
 check(d.creditor===null||(Number.isInteger(d.creditor)&&d.creditor!==s.active&&s.players[d.creditor]&&!s.players[d.creditor].out),'Geçersiz alacaklı');
 const player=p(s);
 player.cash=capacity.maximum;
 transfer(s,capacity.maximum,d.creditor);
 for(const a of s.assets)if(a.owner===s.active){
  a.owner=d.creditor;a.level=0;a.mortgaged=d.creditor!==null;
 }
 releaseCard(s,s.active,d.creditor);
 player.out=true;s.debt=null;
 const recipient=d.creditor===null?'Banka':s.players[d.creditor].name;
 log(s,`${player.name} iflas etti. ${recipient} ${capacity.maximum} kredi aldı. ${capacity.uncovered} kredi silindi.`);
 advance(s);
}

// Yalnızca kesinleşen sunucu çekilmesinde, borç ödenir ödenmez dur.
function settleDeparture(s:State,rng:()=>number){
 while(s.debt){
  if(liquidationCapacity(s).canBankrupt){bankruptcy(s);return}
  const amount=s.debt.amount;
  while(p(s).cash<amount){
   const sale=nextSale(s);
   if(sale){
    s.assets[sale.id].level--;
    p(s).cash+=buildingSaleValue(sale.group);
   }else{
    const t=BOARD.find(x=>canMortgage(s,x.id));
    check(t,'Tasfiye kaynağı bulunamadı');
    s.assets[t.id].mortgaged=true;
    p(s).cash+=mortgageValue(t.id);
   }
  }
  settleDebt(s,rng,true);
 }
}
const intCash=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const trading=new Set(['offer','counter','accept','reject','retract']);
export function validateTrade(s:PublicState,from:number,t:Trade){
 check(t&&Number.isInteger(from)&&s.players[from]&&!s.players[from].out&&
  Number.isInteger(t.to)&&t.to!==from&&s.players[t.to]&&!s.players[t.to].out,'Geçersiz taraf');
 check(Array.isArray(t.give)&&Array.isArray(t.take)&&intCash(t.giveCash)&&intCash(t.takeCash),'Geçersiz takas');
 const all=[...t.give,...t.take];
 check(t.card===undefined||((t.card==='give'||t.card==='take')&&s.economy?.jailOwner===(t.card==='give'?from:t.to)),'Hapis çıkış kartı bu oyuncuda değil.');
 check(t.card||all.length||t.giveCash||t.takeCash,'Boş teklif');
 check(new Set(all).size===all.length,'Tekrarlanan mülk');
 for(const [ids,owner,cash] of [[t.give,from,t.giveCash],[t.take,t.to,t.takeCash]] as const){
  check(s.players[owner].cash>=cash,'Yetersiz nakit');
  for(const id of ids){
   validTile(id);
   check(s.assets[id].owner===owner,'Mülk sahibini kontrol edin.');
   const peers=group(id).filter(i=>customRules(s)?.development!=='free'||s.assets[i].owner===owner);
   check(!peers.some(i=>s.assets[i].level)||peers.every(i=>ids.includes(i)),
    'Binalı grubun tüm mülklerini birlikte seçin.');
  }
 }
}
export function tradeBlock(s:PublicState,t:Offer){
 if(s.phase==='manage')return '';
 if(s.phase!=='debt')return 'Yönetim veya borç aşamasında kabul edilebilir.';
 const income=s.active===t.from?t.takeCash-t.giveCash:s.active===t.to?t.giveCash-t.takeCash:0;
 return income>0?'':'Takas, borçlunun nakit açığını azaltmalı.';
}
function handleTrade(s:State,c:Command,rng:()=>number){
 check(s.phase!=='opening','Bu aşamada teklif verilemez.');
 const from=c.actor;
 if(c.type!=='offer'){
  const t=s.offers.find(x=>x.id===c.offerId);
  check(t,'Teklif artık geçerli değil.');
  check(from===(c.type==='retract'?t.from:t.to),'Bu teklife yetkiniz yok.');
  s.offers.splice(s.offers.indexOf(t),1);
  if(c.type==='accept'){
   validateTrade(s,t.from,t);
   const reason=tradeBlock(s,t);
   check(!reason,reason);
   s.players[t.from].cash+=t.takeCash-t.giveCash;
   s.players[t.to].cash+=t.giveCash-t.takeCash;
   for(const id of t.give)s.assets[id].owner=t.to;
   for(const id of t.take)s.assets[id].owner=t.from;
   countStat(s,t.from,'trades');
   countStat(s,t.to,'trades');
   if(t.card)s.economy!.jailOwner=t.card==='give'?t.to:t.from;
   log(s,`${s.players[t.from].name} ve ${s.players[t.to].name} takası tamamladı.`);
   if(s.debt)settleDebt(s,rng);
   return;
  }
  if(c.type!=='counter'){
   log(s,c.type==='reject'?'Teklif reddedildi.':'Teklif geri çekildi.');
   return;
  }
  check(c.trade?.to===t.from,'Karşı teklif yalnız gönderene iletilebilir.');
 }
 check(c.trade,'Teklif eksik');
 validateTrade(s,from,c.trade);
 check(s.offers.filter(t=>t.from===from).length<5,'Önce bekleyen beş teklifinizden birini geri çekin.');
 s.offers.push({...structuredClone(c.trade),from,id:s.version+1});
 log(s,`${s.players[from].name} → ${s.players[c.trade.to].name} yeni teklif.`);
}
// Invalidate changed deeds even if a later move would undo the change.
function refreshOffers(s:State,before:State){
 s.offers=s.offers.filter(t=>{
  if(t.card&&s.economy?.jailOwner!==(t.card==='give'?t.from:t.to))return false;
  if(s.result||s.players[t.from].out||s.players[t.to].out||
     s.players[t.from].cash<t.giveCash||s.players[t.to].cash<t.takeCash)return false;
  return [...t.give,...t.take].every(i=>{
   const a=s.assets[i],b=before.assets[i];
   return a.owner===b.owner&&a.level===b.level&&a.mortgaged===b.mortgaged&&
    group(i).every(j=>s.assets[j].level===before.assets[j].level);
  });
 });
}
export function dispatch(original:State,c:Command,rng=Math.random,now?:number,shared=false):State{const s=structuredClone(original);check(s.phase!=='finished','Oyun bitti');check(Number.isInteger(c.actor)&&s.players[c.actor]&&!s.players[c.actor].out,'Geçersiz oyuncu');const actor=s.phase==='auction'?s.auction!.next:s.active;const simultaneous=shared&&s.auction&&(c.type==='pass'||c.type==='bid');
 if(simultaneous)check(s.auction!.leader!==c.actor&&!s.auction!.passed.includes(c.actor),'Müzayededen çekildiniz veya lidersiniz.');
 check(simultaneous||trading.has(c.type)||c.actor===actor,'Sıra sende değil');const is=(...phases:Phase[])=>check(phases.includes(s.phase),'Bu aşamada yapılamaz');const pl=p(s);observeTime(s,now);
 switch(c.type){
 case 'startRoll':is('opening');startRoll(s,rng,now);break;
 case 'roll':{is('roll');const d=throwPair(rng);s.dice=d;const pair=d[0]===d[1],steps=d[0]+d[1];log(s,`${pl.name} ${d.join(' + ')} attı.`);if(pl.jailed){s.extra=false;if(pair){pl.jailed=false;pl.attempts=0;move(s,steps,rng)}else if(++pl.attempts>=RULES.jailAttemptLimit)charge(s,RULES.jailFee,null,rng,'jailMove');else advance(s)}else{s.doubles=pair?s.doubles+1:0;s.extra=pair;if(s.doubles===RULES.doublesLimit)jail(s);else move(s,steps,rng)}break}
 case 'chooseCash':case 'chooseRent':{
  is('choice');
  const eco=s.economy,e=eco?.choice;
  check(eco&&e&&events[e.card]?.cash,'Geçersiz kart');
  if(c.type==='chooseCash')pl.cash+=events[e.card].cash!;
  else eco.effects.push(e);
  eco.choice=null;s.phase='manage';
  log(s,pl.name+(c.type==='chooseCash'?' nakit aldı.':' kira etkisini seçti.'));
  break;
 }
 case 'useCard':
  is('roll');check(pl.jailed&&s.economy?.jailOwner===s.active,'Kart kullanılamaz.');
  releaseCard(s,s.active);pl.jailed=false;pl.attempts=0;log(s,pl.name+' hapis çıkış kartını kullandı.');break;
 case 'payJail':is('roll');check(pl.jailed&&pl.cash>=RULES.jailFee,'Gözaltı ödemesi yapılamaz');pl.cash-=RULES.jailFee;pl.jailed=false;pl.attempts=0;log(s,`${pl.name} gözaltından çıktı.`);break;
 case 'buy':{is('buy');const t=BOARD[pl.pos];check(t.price&&s.assets[t.id].owner===null&&pl.cash>=t.price,'Satın alınamaz');pl.cash-=t.price;countStat(s,pl.id,'purchases');s.assets[t.id].owner=pl.id;s.phase='manage';log(s,`${pl.name} ${tileName(s,t.id)} satın aldı.`);break}
 case 'auction':is('buy');openAuction(s);break;
 case 'bid':{is('auction');const a=s.auction!,v=c.amount;check(intCash(v)&&v!>a.bid&&v!<=s.players[c.actor].cash,'Geçersiz teklif');a.bid=v!;a.leader=c.actor;log(s,`${s.players[c.actor].name}: ${v} kredi teklif.`);nextBid(s);break}
 case 'pass':is('auction');s.auction!.passed.push(c.actor);nextBid(s);break;
 case 'end':is('manage');if(s.extra){s.phase='roll';s.extra=false}else advance(s);break;
 case 'build':case 'sell':{is(...(c.type==='sell'?['manage','debt'] as Phase[]:['manage'] as Phase[]));validTile(c.tile);const delta=c.type==='build'?1:-1;check(canChange(s,c.tile,delta),'Eşit geliştirme, sahiplik veya bakiye şartı sağlanmadı');s.assets[c.tile].level+=delta;if(delta>0)countStat(s,pl.id,'builds');pl.cash+=delta===1?-upgradeCost(BOARD[c.tile].group,s.assets[c.tile].level):buildingSaleValue(BOARD[c.tile].group);log(s,`${tileName(s,c.tile)}: seviye ${s.assets[c.tile].level}`);settleDebt(s,rng);break}
 case 'mortgage':is('manage','debt');validTile(c.tile);check(canMortgage(s,c.tile),'İpotek yapılamaz');s.assets[c.tile].mortgaged=true;pl.cash+=mortgageValue(c.tile);log(s,`${tileName(s,c.tile)} ipotek edildi.`);settleDebt(s,rng);break;
 case 'unmortgage':is('manage');validTile(c.tile);check(s.assets[c.tile].owner===pl.id&&s.assets[c.tile].mortgaged&&pl.cash>=releaseCost(c.tile),'İpotek kaldırılamaz');pl.cash-=releaseCost(c.tile);s.assets[c.tile].mortgaged=false;log(s,`${tileName(s,c.tile)} ipoteği kaldırıldı.`);break;
 case 'bankrupt':is('debt');bankruptcy(s);break;
 case 'offer':case 'counter':case 'retract':case 'accept':case 'reject':
  handleTrade(s,c,rng);break;
 default:throw Error('Bilinmeyen komut');
 }
 if(original.phase==='debt'&&!s.debt&&!s.result)finishCheck(s);
 refreshOffers(s,original);
 s.version++;
 return lockLimits(s);
}

// Trusted server event only. A standing bid or creditor must settle first.
export function withdraw(original:State,id:number,rng:()=>number,now?:number):State{
 const s=structuredClone(original),player=s.players[id];
 check(!!player&&!player.out&&s.phase!=='finished','Geçersiz çekilme');
 if(s.opening){
  const o=s.opening,group=o.groups.find(g=>g.length>1)!;
  const index=group.indexOf(id);
  if(index>=0&&index<o.rolled)o.rolled--;
  o.groups=o.groups.map(g=>g.filter(x=>x!==id)).filter(g=>g.length);
  s.order=o.groups.flat();
  player.out=true;
  log(s,player.name+' başlangıçta ayrıldı.');
  if(s.order.length<2){
   s.opening=null;s.phase='finished';s.active=s.order[0];
   s.result={reason:'cancelled',winners:[],completedRounds:0,standings:s.players.map(x=>({id:x.id,rank:null,netWorth:netWorth(s,x.id)}))};
   log(s,'Yeterli oyuncu kalmadı. Maç başlamadı.');
  }else if(group.length-(index>=0?1:0)<2||o.rolled===group.length-(index>=0?1:0)){
   resolveOpening(s,now);
  }else s.active=o.groups.find(g=>g.length>1)![o.rolled];
  s.version++;
  return lockLimits(s);
 }
 observeTime(s,now);
 check(!s.auction&&s.debt?.creditor!==id,'Önce bekleyen işlem tamamlanmalı');
 if(s.active===id&&s.phase==='debt')settleDeparture(s,rng);
 if(!player.out&&s.result===null&&!s.auction){

  releaseCard(s,id);
  if(s.active===id&&s.economy)s.economy.choice=null;
  for(const asset of s.assets)if(asset.owner===id){
   asset.owner=null;asset.level=0;asset.mortgaged=false;
  }
  player.out=true;
  log(s,`${player.name} oyundan çekildi.`);
  if(s.active===id)advance(s);
  else finishCheck(s);
 }
 refreshOffers(s,original);
 s.version++;
 return lockLimits(s);
}
