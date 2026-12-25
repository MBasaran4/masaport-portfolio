import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,dispatch,withdraw} from '../dist/engine.js';
import {readyGame} from './ready-game.mjs';
import {Match,grace} from '../match.mjs';

function room(n=3,phase='opening'){
 const names=['Ada','Bora','Cem','Deniz','Ela','Feza'].slice(0,n);
 const initial=(phase==='opening'?createGame:readyGame)(names,'tr',true,()=>.99);
 initial.phase=phase;
 if(phase==='buy')initial.players[0].pos=3;
 if(phase==='debt'){
  initial.debt={amount:150,creditor:1,resume:'manage'};
  initial.players[0].cash=0;initial.assets[5].owner=0;
 }
 const seats=initial.players.map(p=>({seat:p.id,ws:true}));
 const q=[.01,.2];
 const m=new Match('room',initial,seats,()=>q.shift()??.9,0,()=>{});
 let seq=0;
 function send(seat,type,now,more={},expectedVersion=m.state.version){
  let result;
  m.command(seats[seat],{gameId:'room',action:{type,...more},requestId:'command-'+seq++,expectedVersion},now,r=>result=r);
  return result;
 }
 const bid=(id,amount,now,v)=>send(id,'bid',now,{amount},v);
 return {m,seats,initial,send,bid};
}

test('Başlangıçta süre sınırı, sabit kimlikler ve kazanan olmadan iptal',()=>{
 const {m,seats,send}=room();
 assert.equal(grace,180000);
 Object.assign(seats[0],{ws:null,offline:0});
 m.departures(179999);assert.equal(m.state.active,0);
 m.departures(180000);assert.deepEqual(m.state.order,[1,2]);
 assert.ok(send(1,'startRoll',180001).ok);
 assert.ok(send(2,'startRoll',180002).ok);
 assert.equal(m.state.phase,'roll');assert.equal(m.state.active,2);
 const two=room(2);
 two.seats[0].leaving=true;two.m.departures(0);
 assert.equal(two.m.state.phase,'finished');
 assert.equal(two.m.state.result.reason,'cancelled');
 assert.deepEqual(two.m.state.result.winners,[]);assert.equal(two.m.state.winner,null);
});
test('Başlangıç eşitliğinde atmış ve bekleyen koltuklar güvenle çıkar',()=>{
 const {initial}=room(4);
 const roll=(s,x)=>dispatch(s,{type:'startRoll',actor:s.active},()=>x);
 let s=initial;
 for(const x of [.9,.9,.1,.1])s=roll(s,x);
 s=roll(s,.7);
 s=withdraw(s,0,Math.random);
 assert.deepEqual(s.opening.groups,[[1],[2,3]]);
 assert.equal(s.active,2);
 s=withdraw(s,3,Math.random);
 assert.deepEqual(s.order,[1,2]);assert.equal(s.phase,'roll');
 let t=roll(roll(initial,.1),.8);
 t=withdraw(t,3,Math.random);t=withdraw(t,2,Math.random);
 assert.deepEqual(t.order,[1,0]);assert.equal(t.active,1);
});
test('AFK eşiği, aktif çoğunluk, tek oy ve zorunlu hamleyle iptal',()=>{
 const {m,seats,send}=room(5,'debt');
 seats[4].ws=null;seats[4].offline=0;
 assert.deepEqual(m.afk(59999),[]);
 assert.equal(m.afk(60000)[0].canVote,false);
 assert.equal(m.vote(seats[1],0,0,119999),false);
 assert.equal(send(0,'end',119999).ok,false);
 assert.equal(m.afk(120000)[0].needed,3);
 for(const i of [0,4])assert.equal(m.vote(seats[i],0,0,120000),false);
 assert.ok(m.vote(seats[1],0,0,120000));
 assert.equal(m.vote(seats[1],0,0,120000),false);
 assert.equal(m.state.phase,'debt');
 assert.ok(send(0,'mortgage',120001,{tile:5}).ok);
 assert.equal(m.state.phase,'debt');assert.deepEqual(m.afk(120001),[]);
 assert.equal(m.vote(seats[2],0,0,120001),false);
 seats[4].ws=true;
 assert.equal(m.vote(seats[1],0,0,240001),false);
 for(const i of [1,2])assert.ok(m.vote(seats[i],0,1,240001));
 assert.equal(m.state.players[0].out,false);
 assert.ok(m.vote(seats[3],0,1,240001));
 assert.equal(m.state.players[0].out,true);
 assert.equal(m.state.players[1].cash,1600);
 assert.equal(m.vote(seats[0],1,0,240001),false);
});
test('İki kişide doğrulanmış AFK için tek oy yeterlidir, borç otomatik tasfiye olmaz',()=>{
 const {m,seats}=room(2,'debt');
 assert.equal(m.expire(200000,m.generation),false);
 assert.equal(m.state.players[0].out,false);
 assert.ok(m.vote(seats[1],0,0,200000));
 assert.equal(m.state.winner,1);assert.equal(m.state.players[1].cash,1600);
 m.departures(300000);assert.equal(m.state.players[1].cash,1600);
});
test('Otomatik hamle AFK süresini silmez, müzayede bekleyişi süre eklemez',()=>{
 const {m}=room(2,'roll');
 for(const now of [30000,50000,70000])assert.ok(m.expire(now,m.generation));
 assert.deepEqual(m.afk(79999),[]);
 assert.equal(m.afk(80000)[0].target,0);
 assert.ok(m.expire(130000,m.generation));
 assert.equal(m.afk(140000)[0].canVote,false);
});
test('Ortak müzayede, sıralı yerel ekonomi, çekilme ve yarışan teklifler',()=>{
 const {m,send,bid,initial}=room(3,'buy');
 const go=(s,actor,type,amount)=>dispatch(s,{actor,type,amount});
 let local=go(initial,0,'auction');
 assert.throws(()=>go(local,2,'bid',10));
 assert.ok(send(0,'auction',0).ok);
 assert.equal(m.deadline,20000);
 assert.ok(bid(2,10,1,1).ok);
 assert.equal(bid(1,11,1,1).code,'STALE_VERSION');
 assert.equal(send(2,'pass',2).ok,false);
 assert.ok(send(1,'pass',3).ok);
 assert.equal(bid(1,15,4).ok,false);
 assert.ok(bid(0,20,5).ok);
 assert.ok(send(2,'pass',6).ok);
 local=go(go(go(local,0,'bid',20),1,'pass'),2,'pass');
 assert.deepEqual(m.state.assets,local.assets);
 assert.deepEqual(m.state.players,local.players);
});
test('Geçersiz teklif süreyi uzatmaz, 5 sn uzatma, 90 sn tavan ve tek tahsilat',()=>{
 const {m,send,bid,seats}=room(3,'buy');
 send(0,'auction',0);
 const old=m.generation;
 for(const amount of [0,-1,1.5,1501])assert.equal(bid(1,amount,19000).ok,false);
 assert.equal(m.deadline,20000);
 assert.ok(bid(1,1,19000).ok);assert.equal(m.deadline,24000);
 assert.equal(m.expire(20000,old),false);
 for(let amount=2;m.deadline<90000;amount++)assert.ok(bid(amount%2,amount,m.deadline-1000).ok);
 assert.equal(m.deadline,90000);
 const {leader,bid:price}=m.state.auction;
 Object.assign(seats[leader],{ws:null,offline:89999});
 const gen=m.generation;
 assert.equal(bid(2,100,90000).code,'EXPIRED');
 assert.equal(m.state.assets[3].owner,leader);
 assert.equal(m.state.players[leader].cash,1500-price);
 assert.equal(m.expire(90000,gen),false);
 assert.equal(m.state.players[leader].cash,1500-price);
});
test('Teklifsiz kapanış mülkü sahipsiz bırakır',()=>{
 const {m,send}=room(2,'buy');
 send(0,'auction',0);
 assert.ok(m.expire(20000,m.generation));
 assert.equal(m.state.assets[3].owner,null);assert.equal(m.state.phase,'manage');
});
