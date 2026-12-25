import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatch,withdraw,liquidationCapacity,rent,releaseCost} from '../dist/engine.js';
import {readyGame} from './ready-game.mjs';
import {encodeSave,parseSave} from '../dist/storage.js';
import {CommandGate} from '../dist/command-gate.js';
import {localGame} from '../dist/game-adapter.js';

function setup(phase='manage'){
 const s=readyGame(['Ada','Bora','Cem'],'world',true,()=>.9);
 s.phase=phase;
 if(phase==='debt'){
  s.players[0].cash=10;
  s.debt={amount:100,creditor:2,resume:'manage'};
 }
 return s;
}
const terms=(to,extra={})=>({to,give:[],take:[],giveCash:10,takeCash:0,...extra});
const send=(s,actor,trade)=>dispatch(s,{type:'offer',actor,trade});
const reply=(s,actor,type='accept',offerId=s.offers[0]?.id,trade)=>dispatch(s,{type,actor,offerId,trade});
const restore=s=>parseSave(encodeSave(s)).state;

test('Sıra dışı teklif normal hamle yetkisi vermez, yalnız yönetimde tamamlanır',()=>{
 const s=send(setup('roll'),1,terms(2));
 assert.equal(s.active,0);
 assert.throws(()=>dispatch(s,{actor:1,type:'roll'}));
 for(const phase of ['roll','buy','auction','opening','finished']){
  assert.throws(()=>reply({...s,phase},2));
 }
 assert.throws(()=>send(setup('opening'),1,terms(2)));
 assert.throws(()=>reply({...s,phase:'manage'},0));
 assert.equal(reply({...s,phase:'manage'},2).players[2].cash,1510);
});
test('Karşı teklif önceki sürümü kapatır, yalnız taraflar yanıtlayabilir',()=>{
 const s=send(setup(),1,terms(2));
 assert.throws(()=>reply(s,0,'counter',1,terms(1)));
 assert.throws(()=>reply(s,2,'counter',1,terms(0)));
 const next=reply(s,2,'counter',1,terms(1,{giveCash:80}));
 assert.deepEqual(next.offers.map(t=>t.id),[2]);
 assert.throws(()=>reply(next,2,'accept',1));
 assert.throws(()=>reply(next,1,'retract'));
 assert.equal(reply(next,2,'retract').offers.length,0);
 assert.equal(reply(next,1,'reject').offers.length,0);
 const done=reply(next,1);
 assert.equal(done.players[1].cash,1580);
 assert.throws(()=>reply(done,1,'accept',2));
});
test('Teklif sınırı oyuncu başına uygulanır ve yeni sırada teklifler korunur',()=>{
 let s=setup();
 for(let i=0;i<5;i++)s=send(s,1,terms(2));
 assert.throws(()=>send(s,1,terms(0)));
 s=send(s,2,terms(1));
 assert.equal(dispatch(s,{type:'end',actor:0}).offers.length,6);
});
test('Güncel sahiplik ve bakiye atomik olarak doğrulanır',()=>{
 const s=setup();s.assets[1].owner=1;s.assets[3].owner=2;
 const pending=send(s,1,terms(2,{give:[1],take:[3],takeCash:20}));
 for(const change of [x=>x.players[2].cash=5,x=>x.assets[3].owner=0,x=>x.players[1].cash=0]){
  const bad=structuredClone(pending);change(bad);
  const before=structuredClone(bad);
  assert.throws(()=>reply(bad,2));assert.deepEqual(bad,before);
  assert.throws(()=>restore(bad));
 }
 const other=send(pending,1,terms(0,{give:[1]}));
 const done=reply(other,2);
 assert.equal(done.offers.length,0);
 assert.deepEqual(done.players.map(p=>p.cash),[1500,1510,1490]);
 assert.equal(done.assets[3].owner,1);assert.equal(done.assets[1].owner,2);
});
test('İpotek devrinde ücret alınmaz, kira ve ipotek kaldırma bedeli korunur',()=>{
 const s=setup();s.assets[5]={owner:1,level:0,mortgaged:true};
 const done=restore(reply(send(s,1,terms(0,{give:[5],giveCash:0})),0));
 assert.equal(done.players[0].cash,1500);assert.equal(done.players[1].cash,1500);
 assert.equal(done.assets[5].mortgaged,true);assert.equal(rent(done,5),0);
 const free=dispatch(done,{type:'unmortgage',actor:0,tile:5});
 assert.equal(free.players[0].cash,1500-releaseCost(5));
});
test('Binalı grup yalnız tam devredilir ve otel korunur',()=>{
 const s=setup();
 for(const id of [1,3])s.assets[id]={owner:0,level:id===1?5:4,mortgaged:false};
 assert.throws(()=>send(s,1,terms(0,{take:[3]})));
 const next=restore(reply(send(s,1,terms(0,{take:[1,3]})),0));
 assert.deepEqual([1,3].map(i=>[next.assets[i].owner,next.assets[i].level]),[[1,5],[1,4]]);
});
test('Açık borçta yalnız net nakit artışı kabul edilir ve borç bir kez tahsil edilir',()=>{
 const s=setup('debt');s.assets[5].owner=0;
 for(const t of [terms(0,{giveCash:10,takeCash:10}),terms(0,{giveCash:0,takeCash:1}),terms(2)]){
  assert.throws(()=>reply(send(s,1,t),t.to));
 }
 const first=send(s,1,terms(0,{giveCash:40,take:[5]}));
 assert.deepEqual(liquidationCapacity(first),liquidationCapacity(s));
 const partial=restore(reply(first,0));
 assert.equal(partial.phase,'debt');assert.equal(partial.debt.amount,100);
 assert.equal(liquidationCapacity(partial).maximum,50);
 const done=reply(send(partial,0,terms(1,{giveCash:5,takeCash:65})),1);
 assert.equal(done.phase,'manage');assert.equal(done.debt,null);
 assert.deepEqual(done.players.map(x=>x.cash),[10,1400,1600]);
 assert.throws(()=>reply(done,1,'accept',3));
});
test('İflas ve ayrılma teklifleri temizler, son borçluya yapay ödeme gelmez',()=>{
 const s=send(setup('debt'),1,terms(0,{giveCash:150}));
 const end=dispatch(s,{type:'bankrupt',actor:0});
 assert.equal(end.offers.length,0);assert.equal(end.players[2].cash,1510);
 s.debt.creditor=null;
 const solo=withdraw(withdraw(s,1,()=>.9),2,()=>.9);
 assert.equal(solo.offers.length,0);assert.equal(solo.phase,'debt');
 assert.equal(dispatch(solo,{type:'bankrupt',actor:0}).result.reason,'noPlayers');
});
test('Eski şema 1 teklifleri onay bekler, sahte veya yinelenen sürümler yüklenmez',()=>{
 const s=setup();delete s.offers;s.phase='trade';s.trade=terms(1);s.version=3;
 const pending=restore(s);
 assert.equal(pending.phase,'manage');assert.equal(pending.players[1].cash,1500);
 assert.equal(reply(pending,1).players[1].cash,1510);
 for(const id of [0,4])assert.throws(()=>restore({...pending,offers:[{...pending.offers[0],id}]}));
 assert.throws(()=>restore({...pending,offers:pending.offers.concat(pending.offers)}));
});
test('Ağ kimliği, eşzamanlı kabul, tekrar ve yerel sonuç eşitliği',()=>{
 const s=setup(),gate=new CommandGate('game',s,()=>.9),local=localGame(s,()=>{});
 const msg=(action,expectedVersion,requestId)=>({action,expectedVersion,requestId,gameId:'game'});
 const offer={type:'offer',trade:terms(2)};
 assert.equal(gate.handle(1,msg({...offer,actor:0},0,'request0')).code,'BAD_REQUEST');
 assert.ok(gate.handle(1,msg(offer,0,'request1')).ok);local.send(offer,1);
 const accept={type:'accept',offerId:1},req=msg(accept,1,'request2');
 assert.equal(gate.handle(0,req).code,'ILLEGAL_MOVE');
 assert.equal(gate.handle(2,msg({...accept,price:0},1,'request3')).code,'BAD_REQUEST');
 assert.ok(gate.handle(2,req).ok);
 assert.equal(gate.handle(2,req).replayed,true);
 assert.equal(gate.handle(2,msg(accept,1,'request4')).code,'STALE_VERSION');
 assert.equal(gate.handle(2,msg(accept,2,'request5')).code,'ILLEGAL_MOVE');
 assert.deepEqual(gate.snapshot(),local.send(accept,2).state);
});
