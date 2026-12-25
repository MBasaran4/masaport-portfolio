import {readyGame} from './ready-game.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatch,marketPercent,netWorth,withdraw} from '../dist/engine.js';
import {encodeSave,parseSave,portfolio} from '../dist/storage.js';
import {startLocal} from '../dist/game-adapter.js';

const names=n=>Array.from({length:n},(_,i)=>'P'+i);
const make=(n=2,limit=1)=>readyGame(names(n),'tr',true,()=>.99,limit);
const go=(s,type,more={},dice=[1,2])=>dispatch(s,{
 type,actor:s.auction?.next??s.trade?.to??s.active,...more
},()=>((dice.shift()??6)-.5)/6);
const restore=s=>parseSave(encodeSave(s)).state;
function last(n=2){
 const s=make(n);
 s.active=n-1;s.phase='manage';
 return s;
}

test('Net varlık tam listeyi, seviye başına yarı maliyeti ve tek ipotek borcunu içerir',()=>{
 const s=make();
 assert.equal(netWorth(s,0),1500);
 s.assets[1]={owner:0,level:2,mortgaged:false};
 s.assets[3]={owner:0,level:1,mortgaged:false};
 s.assets[6]={owner:0,level:0,mortgaged:true};
 const before=structuredClone(s);
 assert.equal(netWorth(s,0),1500+70+90+90+110-61);
 assert.equal(portfolio(s,0).net,1500+35+45+90);
 assert.deepEqual(s,before);
});

test('Bekleyen borç yalnız borçludan bir kez düşer, negatif değer korunur',()=>{
 const s=make();
 s.players[0].cash=20;s.phase='debt';s.debt={amount:100,creditor:1,resume:'manage'};
 assert.equal(netWorth(s,0),-80);
 assert.equal(netWorth(s,1),1500);
});

test('Limit pozitif güvenli tamsayıdır, hamle ve kayıt sonrasında değiştirilemez',()=>{
 for(const limit of [0,-1,1.2,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,null,true,'1']){
  assert.throws(()=>make(2,limit),/tur sınırı/);
 }
 const s=make(2,Number.MAX_SAFE_INTEGER);
 for(const state of [s,go(s,'roll'),restore(s)])assert.throws(()=>{state.roundLimit=2},TypeError);
 assert.equal(startLocal(names(2),'world',true,()=>{},3).snapshot().roundLimit,3);
});

test('2–6 koltukta herkes iki normal sıra oynar, üçüncü döngü başlamaz',()=>{
 for(let n=2;n<=6;n++){
  let s=make(n,2);
  for(let i=0;i<2*n;i++){
   assert.equal(s.active,i%n);
   assert.equal(s.round,1+Math.floor(i/n));
   assert.equal(s.result,null);
   s.players[s.active].pos=7; // 1 + 2 ile ziyaret karesi
   s=go(go(s,'roll'),'end');
  }
  assert.equal(s.round,2);
  assert.equal(s.phase,'finished');
  assert.equal(s.result.completedRounds,2);
  assert.equal(s.result.reason,'roundLimit');
  assert.deepEqual(s.result.winners,s.players.map(p=>p.id));
  assert.equal(s.winner,null);
  assert.deepEqual(restore(s),s);
 }
});

test('İlk ve son koltuk elenince canlı koltuklar döngüyü tamamlar',()=>{
 let s=make(4,2);
 s=withdraw(s,0,()=>.99);
 s=withdraw(s,3,()=>.99);
 s.players[0].cash=9000;
 for(const id of [1,2,1,2]){
  assert.equal(s.active,id);
  s.phase='manage';s=go(s,'end');
 }
 assert.deepEqual(s.result.winners,[1,2]);
 assert.deepEqual(s.result.standings.map(x=>x.rank),[1,1,null,null]);
 assert.equal(s.result.completedRounds,2);
 assert.deepEqual(restore(s),s);
});

test('Çift zar ve ek atış aynı normal sırada kalır',()=>{
 let s=last();s.phase='roll';s.players[1].pos=8;
 s=go(go(s,'roll',{},[1,1]),'end');
 assert.equal(s.phase,'roll');assert.equal(s.active,1);assert.equal(s.result,null);
 s=go(go(s,'roll'),'buy');
 assert.equal(go(s,'end').result.completedRounds,1);
});

test('Başarısız hapis denemesi ve gözaltı kartı son sırayı bitirir',()=>{
 const s=last();s.phase='roll';
 Object.assign(s.players[1],{jailed:true,pos:10});
 assert.equal(go(s,'roll').result.reason,'roundLimit');
 const card=last();card.phase='roll';card.players[1].pos=4;
 card.deck.reverse();
 card.deck.push(...card.deck.splice(card.deck.indexOf(10),1));
 const end=go(card,'roll');
 assert.equal(end.players[1].jailed,true);
 assert.equal(end.result.completedRounds,1);
});

test('Son sırada müzayede zorunludur, bekleyen teklif sonucu durdurmaz',()=>{
 let s=last();s.phase='roll';
 s=go(go(s,'roll'),'auction');
 assert.throws(()=>go(s,'end'));
 s=go(go(s,'bid',{amount:10}),'pass');
 assert.equal(s.result,null);
 s=go(s,'offer',{trade:{to:0,give:[],take:[],giveCash:50,takeCash:0}});
 assert.deepEqual(go(s,'end').offers,[]);
 s=go(s,'accept',{actor:0,offerId:s.offers[0].id});
 assert.equal(s.result,null);
 const end=go(s,'end');
 assert.deepEqual(end.result.winners,[0]);
 assert.equal(end.winner,0);
 assert.deepEqual(end.result.standings.map(x=>x.netWorth),[1550,1530]);
});

test('Son borç ödenir, iflasla tek oyuncu kalırsa önceliği korunur',()=>{
 const s=last();s.phase='debt';s.players[1].cash=10;
 s.debt={amount:40,creditor:0,resume:'manage'};
 assert.throws(()=>go(s,'end'));
 const end=go(s,'bankrupt');
 assert.equal(end.result.reason,'lastPlayer');
 assert.equal(end.result.completedRounds,1);
 assert.equal(end.winner,0);
 assert.equal(end.players[0].cash,1510);
 s.assets[1].owner=1;
 const paid=go(s,'mortgage',{tile:1});
 assert.equal(paid.result,null);
 assert.equal(go(paid,'end').result.reason,'roundLimit');
});

test('Sonuç tek sefer oluşur, yeni hamle ve çekilme reddedilir',()=>{
 const s=last(3);s.players[1].cash++;
 const end=go(s,'end'),before=structuredClone(end);
 assert.equal(end.winner,1);
 assert.deepEqual(end.result.standings.map(x=>x.rank),[1,2,2]);
 assert.throws(()=>go(end,'roll'));
 assert.throws(()=>withdraw(end,1,()=>.99));
 assert.deepEqual(end,before);
});

test('Eski sonuç açık banka borcunu bir kez düşer, yeni oyunda karar borcu bekler',()=>{
 const s=make();
 s.phase='debt';s.debt={amount:100,creditor:null,resume:'manage'};s.players[0].cash=15;
 const pending=withdraw(s,1,()=>.99);
 assert.equal(pending.phase,'debt');
 assert.equal(pending.result,null);
 const none=go(restore(pending),'bankrupt');
 assert.equal(none.result.reason,'noPlayers');
 const end=restore({...pending,phase:'finished',debt:null,winner:0,result:{
  reason:'lastPlayer',winners:[0],completedRounds:0,unpaidBankDebt:100,
  standings:[{id:0,netWorth:-85,rank:1},{id:1,netWorth:1500,rank:null}]
 }});
 assert.equal(end.winner,0);
 assert.equal(end.debt,null);
 assert.equal(end.result.standings[0].netWorth,-85);
 assert.equal(netWorth(restore(end),0),-85);
 assert.throws(()=>restore({...end,result:{...end.result,unpaidBankDebt:101}}));
});

test('Limitsiz oyun ve eski şema 1 kayıtları pazar döngüsünü ve tek kazananı korur',()=>{
 const s=readyGame(names(2));
 s.round=3;s.active=1;s.phase='manage';
 function legacy(state){
  const old=JSON.parse(encodeSave(state));
  delete old.state.result;delete old.state.roundLimit;
  return parseSave(JSON.stringify(old)).state;
 }
 const next=go(legacy(s),'end');
 assert.equal(next.roundLimit,null);assert.equal(next.round,4);
 assert.equal(marketPercent(next),120);
 const end=legacy(withdraw(next,0,()=>.99));
 assert.equal(end.result.completedRounds,3);
 assert.deepEqual(end.result.winners,[1]);
 const none=structuredClone(end);
 none.players[1].out=true;none.winner=null;
 assert.equal(legacy(none).result.reason,'noPlayers');
});

test('Kayıt doğrulama sahte sonuç, çelişkili sıralama ve geçersiz limitleri reddeder',()=>{
 const end=go(last(),'end');
 for(const edit of [
  s=>s.winner=0,s=>s.result.winners=[0,99],s=>s.result.winners=[1],
  s=>s.result.standings[0].netWorth++,s=>s.result.standings.reverse(),
  s=>s.result.standings[0].rank=2,s=>s.result.completedRounds=2,
  s=>s.result.reason='lastPlayer',s=>s.roundLimit=2,s=>s.roundLimit=null,
  s=>s.active=0,s=>delete s.result,s=>delete s.roundLimit
 ]){
  const bad=structuredClone(end);edit(bad);assert.throws(()=>restore(bad));
 }
 for(const limit of [-1,0,.5,'1',2**53])assert.throws(()=>restore({...make(),roundLimit:limit}));
 assert.throws(()=>restore({...make(),result:end.result}));
});
