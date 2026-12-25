import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,dispatch,withdraw,rent,rentPercent,netWorth,marketPercent,liquidationCapacity,remainingCycles} from '../dist/engine.js';
import {encodeSave,parseSave} from '../dist/storage.js';
import {CommandGate} from '../dist/command-gate.js';
import {localGame} from '../dist/game-adapter.js';
import {Match,grace} from '../match.mjs';
import {readyGame} from './ready-game.mjs';

const names=['Ada','Bora','Cem'];
const custom={mode:'custom',base:'plus',mandatory:false,development:'free',park:true};
function game(mode={mode:'plus'}){
 if(!mode.timeLimitMs)return readyGame(names,'world',mode,()=>.99);
 let s=createGame(names,'world',mode,()=>.99);
 for(const actor of s.order)s=dispatch(s,{actor,type:'startRoll'},()=>.99-actor/6,0);
 return s;
}
const restore=s=>parseSave(encodeSave(s)).state;
const act=(s,type,more={},now=0)=>dispatch(s,{actor:s.active,type,...more},()=>.01,now);
function draw(card,settings){
 const s=game(settings);
 s.deck.push(...s.deck.splice(s.deck.indexOf(card),1));
 return act(s,'roll');
}
function wrap(s){
 s=structuredClone(s);s.active=2;s.phase='manage';s.extra=false;
 return act(s,'end');
}
const members=()=>names.map((_,seat)=>({seat,ws:true}));
test('Dört mod, sabit ayarlar, doğrulanmış ön ayarlar ve eski piyasa',()=>{
 for(const [settings,count] of [[{mode:'classic'},13],[{mode:'plus'},20],[{mode:'quick'},13],[custom,20]]){
  const s=restore(createGame(names,'tr',settings));
  assert.equal(s.deck.length,count);assert.equal(s.timeLimitMs,settings.mode==='quick'?2700000:null);
  assert.equal(s.players[0].cash,1500);assert.throws(()=>s.settings.mode='classic');
  assert.throws(()=>s.settings=custom);
 }
 for(const bad of [null,{mode:'fast'},{mode:'quick',park:true},{...custom,roundLimit:2,timeLimitMs:10},
  {...custom,development:'infinite'},{...custom,mandatory:1},{...custom,base:'quick'},{...custom,timeLimitMs:-1}])
  assert.throws(()=>createGame(names,'tr',bad));
 const classic=game({mode:'classic'}),legacy=game(true);
 for(const s of [classic,legacy])s.round=4;
 assert.equal(marketPercent(restore(legacy)),120);assert.equal(marketPercent(restore(classic)),100);
 assert.equal(restore(legacy).settings,undefined);
 assert.throws(()=>restore({...classic,settings:{mode:'quick'}}));
});
test('Genel, bölgesel ve oyuncu etkileri kısmi turu saymaz, yalnız kirayı değiştirir',()=>{
 let s=draw(13);s.assets[1].owner=0;s.assets[3].owner=0;s.assets[5].owner=1;
 const value=netWorth(s,0);
 assert.equal(rent(s,1),13);assert.equal(rent(s,5),22);
 assert.equal(remainingCycles(s,s.economy.effects[0]),2);
 s=wrap(s);assert.equal(remainingCycles(s,s.economy.effects[0]),2);
 s=wrap(s);assert.equal(remainingCycles(s,s.economy.effects[0]),1);
 s=wrap(s);assert.equal(s.economy.effects.length,0);assert.equal(rent(s,1),12);
 assert.equal(netWorth(s,0),value);
 const region=draw(15);assert.equal(rentPercent(region,1),120);assert.equal(rentPercent(region,6),100);
 const player=draw(17);player.assets[1].owner=0;player.assets[3].owner=1;
 assert.equal(rentPercent(player,1),110);assert.equal(rentPercent(player,3),100);
 assert.equal(draw(14).economy.effects[0].target,null);
 assert.equal(rentPercent(draw(16),1),80);
});
test('Kira yüzdeleri toplanır, tek yuvarlama yapılır ve iki yönde sınır uygulanır',()=>{
 const s=game();s.assets[1].owner=0;
 const effects=(...ids)=>s.economy.effects=ids.map(id=>draw(id).economy.effects[0]);
 effects(13,13);assert.equal(rent(s,1),7);
 effects(13,15,15,17);assert.equal(rentPercent(s,1),140);
 effects(14,16,16);assert.equal(rentPercent(s,1),60);
 s.assets[1].mortgaged=true;assert.equal(rent(s,1),0);
});
test('Seçim sunucuda yetkili, yeniden yüklenebilir ve tek seferliktir',()=>{
 for(const card of [18,19]){
  const s=restore(draw(card));assert.equal(s.phase,'choice');
  assert.throws(()=>act(s,'end'));assert.throws(()=>act(s,'chooseCash',{actor:1}));
  const gate=new CommandGate('eco',s,()=>0);
  const msg={gameId:'eco',expectedVersion:s.version,requestId:'event-001',action:{type:'chooseRent'}};
  assert.equal(gate.handle(1,msg).code,'ILLEGAL_MOVE');
  assert.equal(gate.handle(0,{...msg,action:{...msg.action,target:5}}).code,'BAD_REQUEST');
  assert.ok(gate.handle(0,msg).ok);assert.ok(gate.handle(0,msg).replayed);
  const local=localGame(s,()=>{}).send(msg.action).state;
  assert.deepEqual(gate.snapshot(),local);assert.equal(local.economy.effects.length,1);
  const paid=act(s,'chooseCash');assert.equal(paid.players[0].cash,card===18?1560:1540);
  assert.throws(()=>act(paid,'chooseCash'));
 }
});
test('Kart seçimi AFK, süre sonu ve kalıcı ayrılmada kilitlenmez',()=>{
 const s=draw(18,{...custom,timeLimitMs:1000}),people=members();
 const match=new Match('eco',s,people,()=>0,0,()=>{});
 assert.equal(match.deadline,null);assert.equal(match.afk(120000)[0].canVote,true);
 assert.equal(match.expire(120000,match.generation),false);
 Object.assign(people[0],{ws:null,offline:120000});match.departures(120000+grace);
 assert.equal(match.state.players[0].out,true);assert.equal(match.state.economy.choice,null);
 assert.equal(match.state.players[0].cash,1500);assert.equal(match.state.active,1);
 const paid=act(s,'chooseCash',{},2000);assert.equal(paid.result,null);
 assert.equal(wrap(paid).result.reason,'timeLimit');
});
test('Hapis kartı desteden çıkar, karşı teklifle devredilir ve bir kez kullanılır',()=>{
 const s=draw(12,{mode:'classic'});assert.equal(s.economy.jailOwner,0);
 assert.equal(netWorth(s,0),1500);
 const trade={to:1,give:[],take:[],giveCash:0,takeCash:0,card:'give'};
 assert.throws(()=>act(s,'offer',{actor:2,trade}));
 const offer=act(s,'offer',{trade});
 const counter=restore(act(offer,'counter',{actor:1,offerId:offer.version,trade:{...trade,to:0,card:'take',giveCash:20}}));
 assert.throws(()=>act(counter,'accept',{actor:1,offerId:offer.version}));
 const accepted=act(counter,'accept',{offerId:counter.version});
 assert.equal(accepted.economy.jailOwner,1);assert.equal(accepted.players[0].cash,1520);
 assert.throws(()=>act(accepted,'accept',{offerId:counter.version}));
 const turn=structuredClone(accepted);turn.active=1;turn.phase='roll';
 assert.throws(()=>act(turn,'useCard'));
 Object.assign(turn.players[1],{pos:10,jailed:true,attempts:2});
 const free=restore(act(turn,'useCard'));
 assert.equal(free.players[1].cash,1480);assert.equal(free.players[1].jailed,false);
 assert.equal(free.discard.filter(i=>i===12).length,1);assert.equal(free.economy.jailOwner,null);
 assert.throws(()=>act(free,'useCard'));assert.throws(()=>restore({...turn,discard:[12]}));
});
test('Kart alacaklıya devredilir, banka ve çekilme halinde desteye döner',()=>{
 const s=draw(12);s.players[0].cash=0;s.debt={amount:100,creditor:1,resume:'manage'};s.phase='debt';
 assert.equal(liquidationCapacity(s).maximum,0);
 assert.equal(restore(act(s,'bankrupt')).economy.jailOwner,1);
 assert.equal(withdraw(s,0,Math.random).economy.jailOwner,1);
 s.debt.creditor=null;
 assert.ok(restore(act(s,'bankrupt')).discard.includes(12));
 assert.ok(restore(withdraw(draw(12),0,Math.random)).discard.includes(12));
});
test('Vergi havuzu sadece ödenen tutarı alır ve bir kez dağıtır',()=>{
 const tax=(cash,settings=custom)=>{
  const s=game(settings);s.players[0].pos=2;s.players[0].cash=cash;return act(s,'roll');
 };
 assert.equal(tax(100).economy.pool,100);
 assert.equal(tax(100,{mode:'classic'}).economy.pool,0);
 assert.equal(tax(100,{mode:'plus'}).economy.pool,0);
 const owing=tax(20);assert.equal(owing.economy.pool,0);
 assert.equal(act(owing,'bankrupt').economy.pool,20);
 owing.assets[5].owner=0;
 const paid=restore(act(owing,'mortgage',{tile:5}));assert.equal(paid.economy.pool,100);
 paid.phase='roll';paid.players[0].pos=18;
 const park=act(paid,'roll');assert.equal(park.players[0].cash,120);assert.equal(park.economy.pool,0);
 park.phase='roll';park.players[0].pos=18;assert.equal(act(park,'roll').players[0].cash,120);
});
test('Özel müzayede, serbest gelişim, ipotek, satış ve grup devri',()=>{
 const s=game(custom);s.phase='buy';s.players[0].pos=3;
 let next=act(s,'auction');assert.equal(next.phase,'manage');assert.equal(next.auction,null);
 next.assets[1].owner=0;next.assets[3].owner=1;
 for(let i=0;i<3;i++)next=restore(act(next,'build',{tile:1}));
 assert.throws(()=>act(next,'mortgage',{tile:1}));
 const sale=act(next,'sell',{tile:1});assert.equal(sale.assets[1].level,2);
 const offer=act(sale,'offer',{trade:{to:2,give:[1],take:[],giveCash:0,takeCash:0}});
 const done=restore(act(offer,'accept',{actor:2,offerId:offer.version}));
 assert.equal(done.assets[1].owner,2);assert.equal(done.assets[1].level,2);
 const uneven=game({...custom,development:'uneven'});uneven.phase='manage';uneven.assets[1].owner=0;
 assert.throws(()=>act(uneven,'build',{tile:1}));
 uneven.assets[3].owner=0;
 assert.equal(restore(act(act(uneven,'build',{tile:1}),'build',{tile:1})).assets[1].level,2);
});
test('Geçici kopuş üç kişilik AFK çoğunluğunu tek oya indirmez',()=>{
 const people=members(),m=new Match('eco',draw(19),people,()=>0,0,()=>{});
 Object.assign(people[2],{ws:null,offline:0});
 assert.equal(m.afk(120000)[0].needed,2);
 assert.equal(m.vote(people[2],0,0,120000),false);
 assert.ok(m.vote(people[1],0,0,120000));assert.equal(m.state.players[0].out,false);
 people[2].ws=true;assert.ok(m.vote(people[2],0,0,120001));assert.equal(m.state.players[0].out,true);
});
