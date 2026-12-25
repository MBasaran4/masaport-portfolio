import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,dispatch,remainingMs,withdraw} from '../dist/engine.js';
import {CommandGate} from '../dist/command-gate.js';
import {localGame} from '../dist/game-adapter.js';
import {encodeSave,parseSave} from '../dist/storage.js';
import {Match} from '../match.mjs';

const names=n=>Array.from({length:n},(_,i)=>'Player'+i);
const make=(n=2,time,rounds)=>createGame(names(n),'tr',true,()=>.99,rounds,time);
const restore=s=>parseSave(encodeSave(s)).state;
function play(s,type,now=0,more={},dice=[1,2]){
 const actor=s.auction?.next??s.trade?.to??s.active;
 return dispatch(s,{type,actor,...more},()=>((dice.shift()??6)-.5)/6,now);
}
const start=(s,dice,now=0)=>play(s,'startRoll',now,{},dice);
function timed(n=2){
 let s=make(n,1000);
 for(let i=0;i<n;i++)s=start(s,[6-i,6],100);
 return s;
}
function last(n=2){
 const s=timed(n);s.active=n-1;s.phase='manage';return s;
}

test('2–6 oyuncu, artan çift zarlar azalan sıra verir, koltuklar ve ekonomi sabit kalır',()=>{
 for(let n=2;n<=6;n++){
  let s=make(n);
  const before=structuredClone(s);
  for(let id=0;id<n;id++){
   assert.equal(s.active,id);
   s=restore(start(s,[id+1,id+1]));
   for(const key of ['players','assets','deck','discard','round','extra','doubles','dice','market']){
    assert.deepEqual(s[key],before[key]);
   }
  }
  assert.deepEqual(s.order,names(n).map((_,i)=>n-1-i));
  assert.equal(s.active,n-1);
  assert.equal(s.phase,'roll');
  assert.equal(s.timeLimitMs,null);assert.equal(s.startedAtMs,null);
  assert.throws(()=>start(s,[1,1]));
 }
});

test('İki bağımsız eşitlik, tekrar eşitliği ve kayıt dönüşü sıra aralıklarını korur',()=>{
 let s=make(5,1000);
 for(const pair of [[6,4],[2,2],[5,5],[1,3],[3,4]])s=start(s,pair);
 assert.deepEqual(s.opening.groups,[[0,2],[4],[1,3]]);
 for(const [id,pair] of [[0,[1,2]],[2,[2,1]],[0,[1,1]],[2,[1,2]],[1,[6,5]],[3,[6,6]]]){
  assert.equal(s.active,id);
  assert.equal(s.startedAtMs,null);
  s=restore(start(s,pair,90000));
 }
 assert.deepEqual(s.order,[2,0,4,3,1]);
 assert.equal(s.startedAtMs,90000);
 for(const id of [2,0,4,3,1]){
  assert.equal(s.active,id);
  s.phase='manage';s=play(s,'end',91000);
 }
 assert.deepEqual(s.result.winners,[0,1,2,3,4]);
 assert.equal(restore(s).result.reason,'timeLimit');
});

test('Başlangıç komutu koltuk, kimlik, sürüm, tekrar ve zar sahteciliğini denetler',()=>{
 let calls=0;
 const gate=new CommandGate('game',make(),()=>{calls++;return .2});
 const msg={gameId:'game',expectedVersion:0,requestId:'start-000',action:{type:'startRoll'}};
 assert.equal(gate.handle(1,msg).code,'ILLEGAL_MOVE');
 for(const action of [{type:'roll'},{type:'startRoll',dice:[6,6]},{type:'startRoll',actor:1},{type:'startRoll',now:0}]){
  assert.equal(gate.handle(0,{...msg,action}).ok,false);
 }
 assert.equal(calls,0);
 assert.equal(gate.handle(0,msg).ok,true);
 assert.equal(gate.handle(0,msg).replayed,true);
 assert.equal(gate.handle(1,{...msg,gameId:'old'}).code,'WRONG_GAME');
 assert.equal(gate.handle(1,msg).code,'STALE_VERSION');
 assert.equal(calls,2);
});

test('Geçersiz süre, iki sınır ve taşma reddedilir',()=>{
 for(const time of [0,-1,.5,NaN,Infinity,null,true,'1',Number.MAX_SAFE_INTEGER,2**53]){
  assert.throws(()=>make(2,time));
 }
 assert.throws(()=>make(2,1000,1));
 const s=start(make(2,1000),[6,6]);
 assert.throws(()=>start(s,[1,1],Number.MAX_SAFE_INTEGER));
 assert.throws(()=>{s.timeLimitMs=500});
 assert.throws(()=>{restore(timed()).timeLimitMs=500});
});

test('İlk normal tur başlangıcı, arka planda geçen süre, yeniden yükleme ve geri giden saat',()=>{
 let now=10,saved;
 const dice=[.99,.99,.01,.01,.01,.2];
 const local=s=>localGame(s,state=>saved=encodeSave(state),()=>dice.shift(),()=>now);
 const game=local(make(2,1000));
 game.send({type:'startRoll'});now=90000;
 assert.equal(remainingMs(game.snapshot(),now),null);
 game.send({type:'startRoll'});
 assert.equal(game.snapshot().startedAtMs,90000);
 now+=400;game.send({type:'roll'});
 const resumed=local(parseSave(saved).state);
 assert.equal(remainingMs(resumed.snapshot(),now-1000),600);
 now+=60000;
 assert.equal(remainingMs(resumed.snapshot(),now),0);
 assert.equal(resumed.send({type:'buy'}).state.startedAtMs,90000);
 assert.equal(resumed.send({type:'end'}).state.active,1);
});

test('Tam sınırda bitiş, bir milisaniye önce yeni tur, ek atışta bitiş ertelenir',()=>{
 const s=last();
 assert.equal(play(s,'end',1099).round,2);
 const end=play(s,'end',1100);
 assert.equal(end.round,1);assert.equal(end.result.reason,'timeLimit');
 assert.deepEqual(end.result.winners,[0,1]);
 assert.throws(()=>play(end,'roll',1200));
 s.phase='roll';s.players[1].pos=8;
 const extra=play(play(s,'roll',1100,{},[1,1]),'end',1101);
 assert.equal(extra.phase,'roll');assert.equal(extra.active,1);
 const bought=play(play(extra,'roll',1102),'buy',1103);
 assert.equal(play(bought,'end',1104).result.reason,'timeLimit');
});

test('Müzayede başlangıç sırasını izler, koltukların sahipliği değişmez',()=>{
 let s=make(3);
 for(const pair of [[3,3],[6,6],[2,1]])s=start(s,pair);
 assert.deepEqual(s.order,[1,0,2]);
 s=play(play(s,'roll'),'auction');
 assert.equal(s.auction.next,1);
 s=play(s,'bid',0,{amount:1});
 assert.equal(s.auction.next,0);
 s=play(s,'pass');
 assert.equal(s.auction.next,2);
 assert.equal(play(s,'pass').assets[3].owner,1);
});

test('Son döngüde açık müzayede, teklif ve borç sırayla tamamlanır',()=>{
 const s=last();s.phase='roll';
 let a=play(play(s,'roll',200),'auction',300);
 a=play(a,'bid',1100,{amount:1});assert.equal(a.phase,'auction');
 a=play(a,'pass',1200);
 assert.equal(play(a,'end',1300).winner,1);
 const trade=play(last(),'offer',200,{trade:{to:0,give:[],take:[],giveCash:10,takeCash:0}});
 const accepted=play(trade,'accept',1100,{actor:0,offerId:trade.offers[0].id});
 assert.equal(accepted.phase,'manage');
 assert.equal(play(accepted,'end',1200).winner,0);
 s.phase='debt';s.players[1].cash=10;s.debt={amount:30,creditor:0,resume:'manage'};
 assert.equal(play(s,'bankrupt',1100).result.reason,'lastPlayer');
 s.assets[1].owner=1;
 const paid=play(s,'mortgage',1100,{tile:1});
 assert.equal(paid.phase,'manage');assert.equal(paid.debt,null);
 assert.equal(play(paid,'end',1200).result.reason,'timeLimit');
});

test('Elenen ilk ve son oyuncular süre sınırında atlanır',()=>{
 let s=timed(4);
 s=withdraw(s,0,()=>.5,200);s=withdraw(s,3,()=>.5,300);
 for(const id of [1,2]){
  assert.equal(s.active,id);s.phase='manage';s=play(s,'end',1100);
 }
 assert.deepEqual(s.result.winners,[1,2]);assert.equal(s.round,1);
});

test('Sunucu başlangıcı otomatik oynamaz, işlem saati maç saatinden bağımsızdır',()=>{
 const members=[0,1].map(seat=>({seat,ws:true,missed:0}));
 const values=[.99,.99,.01,.01,.01,.2,.01,.2];
 const rng=()=>values.shift();
 const initial=make(2,1000);
 const m=new Match('match',initial,members,rng,0,()=>{});
 const localValues=[...values];
 let now=90000;
 const local=localGame(initial,()=>{},()=>localValues.shift(),()=>now);
 assert.equal(m.expire(now,m.generation),false);
 assert.equal(m.deadline,null);
 function act(type){
  const v=m.state.version;
  m.command(members[m.state.active],{action:{type},expectedVersion:v,gameId:'match',requestId:'request-'+v},now,r=>assert.ok(r.ok));
  assert.deepEqual(m.state,local.send({type}).state);
 }
 act('startRoll');now+=60000;act('startRoll');
 assert.equal(m.deadline,now+30000);
 const generation=m.generation;
 now+=1000;act('roll');
 assert.equal(m.deadline,now+20000);
 assert.equal(m.expire(now+60000,generation),false);
 act('buy');act('end');act('roll');act('end');
 assert.equal(m.deadline,null);assert.equal(m.state.result.reason,'timeLimit');
});

test('Gecikmiş işlem zaman aşımı tam sınırda yeni döngü açmaz',()=>{
 const s=last();
 const m=new Match('game',s,[],()=>.1,100,()=>{});
 const generation=m.generation;
 assert.equal(m.expire(1100,generation),false);
 assert.equal(m.expire(60101,generation),true);
 assert.equal(m.state.result.reason,'timeLimit');
 assert.equal(m.expire(90100,generation),false);
});

test('Eski kayıt sırası belirlenmiş açılır, yeni bozuk zaman ve zar verisi reddedilir',()=>{
 const s=timed();
 const old={...s,roundLimit:3};
 for(const k of ['order','opening','startDice','timeLimitMs','startedAtMs','lastTimeMs'])delete old[k];
 const migrated=restore(old);
 assert.equal(migrated.phase,'roll');assert.equal(migrated.roundLimit,3);
 assert.deepEqual(migrated.order,[0,1]);
 for(const bad of [{order:[1,1]},{lastTimeMs:99},{startedAtMs:null},{timeLimitMs:0},{roundLimit:1},{startDice:[[7,1],[1,2]]}])
  assert.throws(()=>restore({...s,...bad}));
 const first=start(make(),[1,2]);
 for(const bad of [{active:0},{startedAtMs:1},{opening:{groups:[[1,0]],rolled:1}},{round:2}]){
  assert.throws(()=>restore({...first,...bad}));
 }
});
