import test from 'node:test';
import assert from 'node:assert/strict';
import {readyGame} from './ready-game.mjs';
import {debtOptions,dispatch,liquidationCapacity,netWorth,withdraw,remainingMs} from '../dist/engine.js';
import {portfolio,parseSave,encodeSave} from '../dist/storage.js';
import {localGame} from '../dist/game-adapter.js';
import {CommandGate} from '../dist/command-gate.js';
import {Match,grace} from '../match.mjs';

function owing(amount=100,creditor=1,count=2,cash=10){
 const s=readyGame(Array.from({length:count},(_,i)=>'P'+i),'tr',true,()=>.99);
 s.players[0].cash=cash;
 s.phase='debt';s.debt={amount,creditor,resume:'manage'};
 return s;
}
function own(s,id,level=0,mortgaged=false){
 s.assets[id]={owner:s.active,level,mortgaged};
}
const restore=s=>parseSave(encodeSave(s)).state;
const act=(s,type,tile,now)=>dispatch(s,{actor:s.active,type,tile},()=>.99,now);
function matchOf(s){
 const members=s.players.map(p=>({seat:p.id,ws:true,missed:0}));
 return new Match('debt-game',s,members,()=>.99,0,()=>{});
}
const leave=(m,id)=>Object.assign(m.members[id],{ws:null,offline:0,missed:2});

test('Yeterli nakit anında ödenir, aynı mülkün kirası tekrar tahsil edilmez',()=>{
 const s=owing();s.phase='roll';s.debt=null;s.players[0].cash=8;s.assets[3].owner=1;
 const values=[0,.2];
 const paid=dispatch(s,{actor:0,type:'roll'},()=>values.shift());
 assert.equal(paid.players[0].cash,0);assert.equal(paid.players[1].cash,1508);
 assert.equal(paid.phase,'manage');assert.equal(paid.debt,null);
 assert.equal(liquidationCapacity(paid).canBankrupt,false);
 assert.throws(()=>act(paid,'bankrupt'));
 assert.equal(act(paid,'end').players[1].cash,1508);
});

test('Azami kapasite dengeli satışları ve ardından açılan ipotekleri saf olarak hesaplar',()=>{
 const s=owing(180);own(s,1,2);own(s,3,1);own(s,5,0,true);
 const before=structuredClone(s);
 assert.deepEqual(liquidationCapacity(s),{cash:10,debt:180,shortfall:170,buildingSales:90,
  mortgages:80,maximum:180,uncovered:0,canBankrupt:false});
 assert.equal(netWorth(s,0),170);
 assert.equal(portfolio(s,0).net,0);
 assert.deepEqual(s,before);
 assert.ok(debtOptions(s).find(x=>x.tile===3).reason);
 for(const [type,tile] of [['sell',3],['mortgage',1],['mortgage',5],['bankrupt'],['liquidate'],['roll'],['end'],['offer'],['build',1]]){
  assert.throws(()=>act(s,type,tile));
 }
 let next=s;
 for(const [type,tile] of [['sell',1],['sell',3],['sell',1],['mortgage',3],['mortgage',1]]){
  assert.equal(liquidationCapacity(next).maximum,180);
  assert.throws(()=>act(next,'bankrupt'));
  next=restore(act(next,type,tile));
 }
 assert.equal(next.phase,'manage');assert.equal(next.players[0].cash,0);
 assert.equal(next.players[1].cash,1680);
 assert.deepEqual(s,before);
});

test('Oyuncu tek bina satışını seçer, kalan yatırım ve para korunur',()=>{
 const s=owing(35);own(s,1,1);own(s,3,1);own(s,5);
 const end=act(s,'sell',3);
 assert.equal(end.players[0].cash,5);assert.equal(end.players[1].cash,1535);
 assert.equal(end.assets[1].level,1);assert.equal(end.assets[5].mortgaged,false);
 assert.equal(end.debt,null);assert.equal(end.phase,'manage');
});

test('İflas bütün yasal gelirleri ve ipotekleri bir kez alacaklıya aktarır',()=>{
 const s=owing(181,1,3);own(s,1,2);own(s,3,1);own(s,5,0,true);
 assert.equal(liquidationCapacity(s).uncovered,1);
 const end=restore(act(s,'bankrupt'));
 assert.equal(end.players[1].cash,1680);assert.equal(end.players[0].cash,0);
 for(const tile of [1,3,5])assert.deepEqual(end.assets[tile],{owner:1,level:0,mortgaged:true});
 assert.ok(end.players[0].out);assert.equal(end.active,1);assert.equal(end.debt,null);
 assert.throws(()=>dispatch(end,{actor:0,type:'roll'}));
 assert.throws(()=>withdraw(end,0,Math.random));
 assert.throws(()=>act(end,'bankrupt'));
});

test('Bankaya iflas gelişim ve önceki ipotekleri temizler',()=>{
 const s=owing(1000,null);own(s,1,1);own(s,3,1);own(s,5,0,true);
 const end=restore(act(s,'bankrupt'));
 assert.equal(end.winner,1);assert.equal(end.players[1].cash,1500);
 for(const tile of [1,3,5])assert.deepEqual(end.assets[tile],{owner:null,level:0,mortgaged:false});
});

test('Son rakip ayrıldığında tek borçlu kalabilir, ödeme bitince hemen kazanır',()=>{
 const s=owing(45,null);own(s,1);
 const pending=restore(withdraw(s,1,()=>.99));
 assert.equal(pending.phase,'debt');assert.equal(pending.result,null);
 assert.throws(()=>act(pending,'bankrupt'));
 assert.throws(()=>restore({...pending,phase:'manage',debt:null}));
 assert.throws(()=>restore({...pending,debt:{...pending.debt,creditor:1}}));
 const end=restore(act(pending,'mortgage',1));
 assert.equal(end.players[0].cash,0);assert.equal(end.phase,'finished');
 assert.equal(end.winner,0);assert.equal(end.round,1);assert.equal(end.result.reason,'lastPlayer');
 assert.equal(end.result.unpaidBankDebt,undefined);
 assert.throws(()=>act(end,'end'));
});

function jailDebt(){
 const s=owing(50,null,2,15);
 Object.assign(s.players[0],{jailed:true,pos:10,attempts:3});
 s.debt.resume='jailMove';s.dice=[3,4];own(s,1);
 s.deck.push(...s.deck.splice(s.deck.indexOf(4),1));
 return s;
}
test('Gözaltı borcu kapandıktan sonra kart borcu ayrı çözülür, sonuçsuz oyun kaydedilir',()=>{
 const s=withdraw(jailDebt(),1,()=>.99);
 const next=restore(act(s,'mortgage',1));
 assert.equal(next.players[0].pos,17);assert.equal(next.players[0].jailed,false);
 assert.equal(next.players[0].cash,0);assert.equal(next.result,null);
 assert.deepEqual(next.debt,{amount:80,creditor:null,resume:'manage'});
 const end=restore(act(next,'bankrupt'));
 assert.equal(end.result.reason,'noPlayers');assert.deepEqual(end.result.winners,[]);
 assert.equal(end.winner,null);assert.throws(()=>act(end,'bankrupt'));
});

test('Son döngüde yeniden gözaltı kartı kalıcı ayrılmadan önce sonuç üretmez',()=>{
 const s=jailDebt();
 s.deck.push(...s.deck.splice(s.deck.indexOf(10),1));
 s.order=[1,0];s.startDice=[];
 const end=withdraw({...s,roundLimit:1},0,()=>.99);
 assert.equal(end.players[0].out,true);
 assert.equal(end.assets[1].owner,null);
 assert.equal(end.winner,1);
 assert.equal(restore(end).winner,1);
});

test('Zorunlu ayrılma devam borcunu da çözer, ikinci tahsilat yapmaz',()=>{
 const s=jailDebt();own(s,5);
 const end=restore(withdraw(s,0,()=>.99));
 assert.equal(end.players[0].cash,20);assert.equal(end.players[0].out,true);
 assert.equal(end.assets[1].owner,null);assert.equal(end.assets[5].owner,null);
 assert.equal(end.winner,1);assert.equal(end.discard.length,1);
});

test('Alacaklı borç bitene kadar ayrılmaz, bankaya devir ödeme sonrasında olur',()=>{
 const s=owing(40,1,3);own(s,1);s.assets[5].owner=1;
 assert.throws(()=>withdraw(s,1,()=>.99));
 const match=matchOf(s);leave(match,1);
 match.departures(grace);
 assert.equal(match.state.players[1].out,false);
 match.command(match.members[0],{gameId:'debt-game',requestId:'mortgage-1',expectedVersion:0,
  action:{type:'mortgage',tile:1}},grace+1,r=>assert.ok(r.ok));
 assert.equal(match.state.players[1].cash,1540);assert.ok(match.state.players[1].out);
 assert.equal(match.state.assets[5].owner,null);
 match.departures(grace+2);assert.equal(match.state.players[1].cash,1540);
});

test('Borçta geçici kopuş tasfiye başlatmaz, kalıcı ayrılma yeni sıra gerektirmez',()=>{
 const s=owing(50);own(s,5);const m=matchOf(s);
 const before=m.gate.snapshot();
 leave(m,0);
 m.departures(grace-1);
 assert.deepEqual(m.state,before);
 assert.equal(m.expire(grace-1,m.generation),false);
 m.departures(grace);
 assert.equal(m.state.players[1].cash,1550);
 assert.equal(m.state.players[0].cash,60);
 assert.deepEqual(m.state.assets[5],{owner:null,level:0,mortgaged:false});
 assert.equal(m.state.winner,1);
});

test('Borç zamanlayıcısızdır, eski sayaç etkisizdir, maç saati ve işlem süreleri bağımsızdır',()=>{
 const s=owing(150);own(s,5);own(s,15);
 const m=matchOf({...s,timeLimitMs:1000,startedAtMs:0,lastTimeMs:0});
 const command=(tile,version,now)=>m.command(m.members[0],{gameId:'debt-game',requestId:'test-bid-'+tile,
  expectedVersion:version,action:{type:'mortgage',tile}},now,r=>assert.ok(r.ok));
 const old=m.generation;command(15,0,500);
 assert.equal(m.deadline,null);assert.equal(m.expire(200000,old),false);
 assert.equal(remainingMs(m.state,200000),0);
 assert.equal(m.state.phase,'debt');assert.equal(m.state.players[1].cash,1500);
 command(5,1,200000);
 assert.equal(m.deadline,260000);assert.equal(m.state.players[1].cash,1650);
 assert.equal(m.expire(300000,old),false);
});

test('2–6 oyuncuda farklı sıra ve iki sınır türünde son borç döngüyü bekletir',()=>{
 for(let n=2;n<=6;n++)for(const timed of [true,false]){
  const s=owing(40,1,n);
  s.order.reverse();own(s,1);
  const state=timed?{...s,timeLimitMs:5,startedAtMs:0,lastTimeMs:0}:{...s,roundLimit:1};
  assert.throws(()=>act(state,'end',undefined,10));
  const paid=restore(act(state,'mortgage',1,10));
  assert.equal(paid.phase,'manage');assert.equal(paid.result,null);
  const end=restore(act(paid,'end',undefined,11));
  assert.equal(end.result.reason,timed?'timeLimit':'roundLimit');assert.equal(end.round,1);
 }
});

test('Yetki, sürüm, şema ve tekrar kontrolü yerel iflas sonucunu korur',()=>{
 const s=owing(200);own(s,5);
 const gate=new CommandGate('game',s,()=>.99),local=localGame(s,()=>{});
 const msg={gameId:'game',requestId:'bankrupt-01',expectedVersion:0,action:{type:'bankrupt'}};
 assert.equal(gate.handle(1,msg).code,'ILLEGAL_MOVE');
 for(const key of ['actor','creditor','canBankrupt','maximum','tile','amount']){
  assert.equal(gate.handle(0,{...msg,action:{type:'bankrupt',[key]:1}}).code,'BAD_REQUEST');
 }
 assert.equal(gate.handle(0,{...msg,action:{type:'liquidate'}}).code,'BAD_REQUEST');
 assert.equal(gate.handle(0,{...msg,expectedVersion:5}).code,'STALE_VERSION');
 assert.equal(gate.handle(0,msg).ok,true);
 const end=local.send(msg.action).state;
 assert.deepEqual(gate.snapshot(),end);
 assert.equal(gate.handle(0,msg).replayed,true);
 assert.deepEqual(gate.snapshot(),end);
 assert.equal(gate.handle(0,{...msg,requestId:'bankrupt-02',expectedVersion:1}).code,'ILLEGAL_MOVE');
});
