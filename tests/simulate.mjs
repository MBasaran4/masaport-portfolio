// Local developer benchmark. No wall clock, browser saves or network.
import assert from 'node:assert/strict';
import {debtAction} from './debt-action.mjs';
import {createGame,dispatch,BOARD,rent,rentPercent,releaseCost} from '../dist/engine.js';
import {RULES,upgradeCost} from '../dist/rules.js';

// Optional sensitivity run changes only the initial test fixture.
const startingCash=process.argv[2]===undefined?RULES.startingCash:Number(process.argv[2]);
assert.ok(Number.isSafeInteger(startingCash)&&startingCash>0&&startingCash<=10000);
const modes=['classic','plus','quick','custom'];
const strategies=['balanced','aggressive','reserve','trade','auction'];
const reserves=[220,0,450,160,120];
const groups=BOARD.map(t=>BOARD.filter(x=>t.group&&x.group===t.group).map(x=>x.id));
const summary={actions:0,build:0,buy:0,bid:0,auctions:0,sold:0,offer:0,counter:0,accept:0,
 debts:0,bankrupt:0,useCard:0,chooseCash:0,chooseRent:0,effects:0,affectedRents:0,rentDelta:0};
const rows=[];
function settings(mode,i){
 if(mode!=='custom')return {mode};
 return {mode,base:i%2?'classic':'plus',mandatory:i!==1,park:i%2===0,
  development:['standard','uneven','free','standard','uneven'][i],
  ...(i===4?{timeLimitMs:1800000}:{roundLimit:[25,40,60,80][i]})};
}
function run(mode,map,n,i){
 const seed=10000+n*1000+(map==='tr'?0:100)+i;
 let x=seed;
 const rng=()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/2**32);
 const style=id=>(id+i)%5;
 let s=createGame(Array.from({length:n},(_,j)=>'P'+j),map,settings(mode,i),rng);
 for(const p of s.players)p.cash=startingCash;
 const counts={builds:0,trades:0,auctions:0,purchases:0};
 let actions=0,negotiated=false;
 function step(type,fields={}){
  const before=s;
  s=dispatch(s,{type,actor:s.auction?.next??s.active,...fields},rng,actions*10000);
  actions++;summary.actions++;
  if(Object.hasOwn(summary,type))summary[type]++;
  if(type==='build')counts.builds++;
  if(type==='buy')counts.purchases++;
  if(type==='accept')counts.trades+=2;
  if(s.debt&&!before.debt)summary.debts++;
  if(s.auction&&!before.auction)summary.auctions++;
  if(before.auction&&!s.auction&&s.assets[before.auction.tile].owner!==null){summary.sold++;counts.auctions++}
  if(s.economy.effects.length>before.economy.effects.length)summary.effects++;
  if(type==='roll'||before.debt?.resume==='jailMove'&&!s.debt){
   const tile=s.players[before.active].pos;
   const owner=s.assets[tile].owner;
   if(owner!==null&&owner!==before.active&&rentPercent(s,tile)!==100){
    const delta=rent(s,tile)-rent({...s,economy:{...s.economy,effects:[]}},tile);
    if(delta){summary.affectedRents++;summary.rentDelta+=delta}
   }
  }
  for(const p of s.players)assert.ok(Number.isSafeInteger(p.cash)&&p.cash>=0&&p.pos>=0&&p.pos<40);
  for(const a of s.assets)assert.ok(a.owner===null?!a.level&&!a.mortgaged:!s.players[a.owner].out);
  assert.equal(s.version,actions);
 }
 while(s.phase!=='finished'&&actions<3000&&s.round<=250){
  const p=s.players[s.active],k=style(p.id),budget=p.cash-reserves[k];
  const owns=id=>s.assets[id].owner===p.id;
  switch(s.phase){
   case 'opening':step('startRoll');break;
   case 'roll':
    negotiated=false;
    step(p.jailed&&s.economy.jailOwner===p.id?'useCard':p.jailed&&budget>300?'payJail':'roll');break;
   case 'choice':step(budget<100||k===2?'chooseCash':'chooseRent');break;
   case 'buy':step(budget>=BOARD[p.pos].price&&(k!==4||groups[p.pos].some(owns))?'buy':'auction');break;
   case 'auction':{
    const a=s.auction,b=s.players[a.next],j=style(b.id);
    const synergy=j===3&&groups[a.tile].some(id=>s.assets[id].owner===b.id);
    const value=BOARD[a.tile].price*([.9,1.1,.7,.95,1][j]+(synergy ? .3 : 0));
    const amount=Math.min(a.bid+25,Math.floor(value),b.cash-reserves[j]);
    if(amount>a.bid)step('bid',{amount});else step('pass');
    break;
   }
   case 'manage':{
    const free=s.settings.development==='free';
    const tile=BOARD.find(t=>owns(t.id)&&s.assets[t.id].mortgaged&&budget>=releaseCost(t.id));
    if(tile){step('unmortgage',{tile:tile.id});break}
    const build=BOARD.find(({id,group})=>{
     const a=s.assets[id];
     if(!group||!owns(id)||a.mortgaged||a.level>=RULES.maxLevel||budget<upgradeCost(group,a.level+1))return false;
     return free||groups[id].every(j=>owns(j)&&!s.assets[j].mortgaged&&
      (s.settings.development==='uneven'||s.assets[j].level>=a.level));
    });
    if(build){step('build',{tile:build.id});break}
    if(!negotiated&&actions<=2997){
     negotiated=true;
     const goal=BOARD.find(({id,price})=>{
      const a=s.assets[id];
      return a.owner!==null&&!owns(id)&&!a.mortgaged&&budget>=Math.ceil(price*1.25)&&
       groups[id].some(owns)&&groups[id].every(j=>!s.assets[j].level&&(k===3||j===id||owns(j)));
     });
     if(goal){
      const seller=s.assets[goal.id].owner,price=goal.price;
      step('offer',{trade:{to:seller,giveCash:price,takeCash:0,give:[],take:[goal.id]}});
      step('counter',{actor:seller,offerId:s.offers[0].id,trade:{to:p.id,giveCash:0,takeCash:Math.ceil(price*1.25),give:[goal.id],take:[]}});
      const cash=p.cash+s.players[seller].cash;
      step('accept',{offerId:s.offers[0].id});
      assert.ok(owns(goal.id));assert.equal(s.players[p.id].cash+s.players[seller].cash,cash);
      break;
     }
    }
    step('end');break;
   }
   case 'debt':{const action=debtAction(s);step(action.type,action);break}
   default:throw Error(s.phase);
  }
 }
 const done=s.phase==='finished'&&actions<3000&&s.round<=250;
 for(const key of ['builds','trades','auctions','purchases']){
  const total=s.stats.reduce((sum,v)=>sum+v[key],0);
  assert.equal(total,counts[key]);
 }
 const live=s.players.filter(p=>!p.out);
 rows.push({mode,map,n,seed,done,round:done?s.result.completedRounds:null,
  cash:live.map(p=>p.cash),titles:live.map(p=>s.assets.filter(a=>a.owner===p.id).length),
  seats:s.order.map(id=>({style:strategies[style(id)],win:done&&s.result.winners.includes(id)?1/s.result.winners.length:0}))});
}
for(const mode of modes)for(const map of ['tr','world'])for(let n=2;n<=6;n++)for(let i=0;i<5;i++)run(mode,map,n,i);
function distribution(values){
 values.sort((a,b)=>a-b);
 return [0,.25,.5,.75,1].map(q=>values[Math.floor(q*(values.length-1))]??null);
}
function group(games){
 const finished=games.filter(r=>r.done);
 return {games:games.length,finished:finished.length,capped:games.length-finished.length,
  rounds:distribution(finished.map(r=>r.round)),cash:distribution(finished.flatMap(r=>r.cash)),
  titles:distribution(finished.flatMap(r=>r.titles))};
}
function rates(keys,filter){
 return Object.fromEntries(keys.map(key=>{
  const seats=rows.filter(r=>r.done).flatMap(r=>r.seats.filter((s,i)=>filter(key,s,i)));
  return [key,{entries:seats.length,wins:seats.reduce((sum,s)=>sum+s.win,0)}];
 }));
}
const openingBySize={};
for(let n=2;n<=6;n++){
 const games=rows.filter(r=>r.n===n&&r.done);
 openingBySize[n]=Array.from({length:n},(_,i)=>games.reduce((sum,r)=>sum+r.seats[i].win,0));
}
const by=field=>Object.fromEntries([...new Set(rows.map(r=>r[field]))].map(k=>[k,group(rows.filter(r=>r[field]===k))]));
console.log(JSON.stringify({startingCash,openingBySize,income:RULES.startIncome,all:group(rows),byMode:by('mode'),byPlayers:by('n'),byMap:by('map'),
 strategies:rates(strategies,(key,s)=>s.style===key),order:rates([1,2,3,4,5,6],(key,s,i)=>key===i+1),summary}));
