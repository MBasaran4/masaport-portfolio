import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatch} from '../dist/engine.js';
import {CommandGate} from '../dist/command-gate.js';
import {parsePreferences} from '../dist/storage.js';
import {readyGame} from './ready-game.mjs';

test('Tercihler eski biçimden yüklenir ve yeni değerler doğrulanır',()=>{
 const p=parsePreferences(JSON.stringify({sound:false,volume:.4,camera:'flat',textScale:130,motion:'fast',music:true,musicVolume:.2,graphics:'low',vibration:true,hints:false}));
 assert.deepEqual(parsePreferences(JSON.stringify(p)),p);
 assert.equal(parsePreferences('{"textScale":1000,"graphics":"max","musicVolume":5}').textScale,100);
 assert.equal(parsePreferences('{"musicVolume":5}').musicVolume,.18);
});

test('İstatistikler doğrulanmış satın alma, geliştirme, kira ve müzayedeyi sayar',()=>{
 let s=readyGame(['Ada','Bora']);
 const act=(type,fields={})=>{s=dispatch(s,{type,actor:s.auction?.next??s.active,...fields},()=>.01)};
 s.phase='buy';s.players[0].pos=3;act('buy');
 s.assets[1].owner=0;act('build',{tile:3});
 act('end');s.players[1].pos=1;act('roll');
 assert.equal(s.stats[1].rentOut,32);assert.equal(s.stats[0].rentIn,32);
 assert.equal(s.stats[0].purchases,1);assert.equal(s.stats[0].builds,1);
 s.phase='buy';s.players[1].pos=5;act('auction');act('bid',{amount:10});act('pass');
 assert.equal(s.stats[1].auctions,1);
});

test('Ağ tekrarı ticaret istatistiğini iki kez işlemez',()=>{
 const s=readyGame(['Ada','Bora']);s.phase='manage';
 const gate=new CommandGate('match',s,()=>.99);
 const offer={requestId:'offer-stat',gameId:'match',expectedVersion:0,action:{
  type:'offer',trade:{to:1,give:[],take:[],giveCash:10,takeCash:0}}};
 assert.ok(gate.handle(0,offer).ok);
 const accept={requestId:'accept-stat',gameId:'match',expectedVersion:1,action:{type:'accept',offerId:1}};
 assert.ok(gate.handle(1,accept).ok);
 assert.ok(gate.handle(1,accept).replayed);
 assert.deepEqual(gate.snapshot().stats.map(row=>row.trades),[1,1]);
 assert.deepEqual(readyGame(['Ada','Bora']).stats.map(row=>row.trades),[0,0]);
});
