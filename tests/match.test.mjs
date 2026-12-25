import {readyGame} from './ready-game.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {withdraw} from '../dist/engine.js';
import {Match} from '../match.mjs';

function fixture(phase='roll',count=2){
 const initial=readyGame(Array.from({length:count},(_,i)=>'P'+i),'tr',true,()=>.99);
 initial.phase=phase;
 if(phase==='debt'){
  initial.players[0].cash=10;
  initial.debt={amount:50,creditor:1,resume:'manage'};
 }
 if(phase==='manage'||phase==='debt')initial.assets[5].owner=0;
 const members=initial.players.map(p=>({seat:p.id,ws:true,missed:0}));
 const q=[.01,.2];
 const match=new Match('game',initial,members,()=>q.shift()??.99,0,()=>{});
 function act(now,action,seat=0){
  const version=match.state.version;
  let reply;
  match.command(members[seat],{gameId:'game',requestId:'request-'+version,expectedVersion:version,action},now,r=>reply=r);
  return reply;
 }
 function timeout(deadline){
  assert.equal(match.deadline,deadline);
  assert.ok(match.expire(deadline,match.generation));
 }
 return {match,members,act,timeout,initial};
}
test('Eşit zamanda süre sonu kazanır, eski nesil ve çift uygulama engellenir',()=>{
 const {match,act,timeout}=fixture();
 const gen=match.generation;
 assert.equal(act(30000,{type:'roll'}).code,'EXPIRED');
 assert.equal(match.state.version,1);
 assert.deepEqual(match.state.dice,[1,2]);
 assert.equal(match.expire(50000,gen),false);
 timeout(50000);
 assert.equal(match.state.phase,'auction');
 timeout(70000);
 assert.equal(match.state.phase,'manage');
 timeout(130000);
 assert.equal(match.state.active,1);
 const early=fixture();
 assert.ok(early.act(29999,{type:'roll'}).ok);
 assert.equal(early.match.expire(30000,gen),false);
});
test('Yönetim bütçesi, ticaretin reddi, kabulü ve süre sonu',()=>{
 for(const reply of ['accept','reject','timeout']){
  const {match,act,timeout}=fixture('manage');
  assert.ok(act(8000,{type:'mortgage',tile:5}).ok);
  assert.equal(match.deadline,60000);
  assert.ok(act(20000,{type:'offer',trade:{to:1,give:[],take:[],giveCash:20,takeCash:0}}).ok);
  assert.equal(match.deadline,60000);
  if(reply==='timeout')timeout(60000);
  else assert.ok(act(30000,{type:reply,offerId:match.state.offers[0].id},1).ok);
  assert.equal(match.deadline,reply==='timeout'?90000:60000);
  assert.equal(match.state.players[1].cash,reply==='accept'?1520:1500);
 }
});
test('Borç zaman aşımına uğramaz, seçilen ipotekle ödenir, yetersiz nakit iflasta alacaklıya aktarılır',()=>{
 const {match,act,initial}=fixture('debt');
 assert.equal(match.deadline,null);
 assert.equal(match.expire(90000,match.generation),false);
 assert.equal(match.state.version,0);
 assert.ok(act(95000,{type:'mortgage',tile:5}).ok);
 assert.equal(match.deadline,155000);
 assert.equal(match.state.phase,'manage');
 assert.equal(match.state.players[1].cash,1550);
 assert.ok(match.state.assets[5].mortgaged);
 initial.debt.amount=1000;
 const broke=new Match('b',initial,match.members,Math.random,0,()=>{});
 assert.equal(broke.expire(90000,broke.generation),false);
 broke.command(match.members[0],{gameId:'b',expectedVersion:0,requestId:'bankrupt-0',action:{type:'bankrupt'}},91000,r=>assert.ok(r.ok));
 assert.equal(broke.state.winner,1);
 assert.equal(broke.state.assets[5].owner,1);
 assert.equal(broke.state.players[1].cash,1610);
 const {deck,discard,...withdrawn}=withdraw(initial,0,Math.random);
 assert.deepEqual(withdrawn,broke.state);
});
test('Çekilme borcu önce öder, mülk ve binaları temizler, ticareti iptal eder',()=>{
 const {initial}=fixture('debt',6);
 const paid=withdraw(initial,0,Math.random);
 assert.equal(paid.players[1].cash,1550);
 assert.equal(paid.assets[5].owner,null);
 assert.equal(paid.assets[5].mortgaged,false);
 const trade=fixture('manage',6).initial;
 trade.version=1;trade.offers=[{from:0,id:1,to:2,give:[],take:[],giveCash:10,takeCash:0}];
 trade.assets[1]={owner:2,mortgaged:false,level:3};
 const after=withdraw(trade,2,Math.random);
 assert.deepEqual(after.offers,[]);
 assert.equal(after.phase,'manage');
 assert.deepEqual(after.assets[1],{owner:null,level:0,mortgaged:false});
});
test('Geçici kopuşta sıra devam eder, 180 saniye dolmadan çekilme olmaz',()=>{
 const {match,members,act}=fixture('manage');
 Object.assign(members[1],{ws:null,offline:0});
 act(1000,{type:'end'});
 assert.equal(match.state.active,1);
 assert.equal(act(2000,{type:'roll'},1).ok,false);
 match.departures(179999);assert.equal(match.state.winner,null);
 match.departures(180000);assert.equal(match.state.winner,0);
 assert.equal(match.deadline,null);
});
test('Bekleyen geçerli teklif önce sonuçlanır, sonra lider çekilir',()=>{
 const {match,members,act}=fixture('roll',3);
 act(0,{type:'roll'});act(1,{type:'auction'});act(2,{type:'bid',amount:10});
 Object.assign(members[0],{ws:null,offline:-180000});
 match.departures(3);assert.ok(match.state.auction);
 act(4,{type:'pass'},1);act(5,{type:'pass'},2);
 assert.equal(match.state.players[0].cash,1490);
 assert.ok(match.state.players[0].out);
 assert.equal(match.state.assets[3].owner,null);
 assert.equal(match.state.active,1);
});
