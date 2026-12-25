import {groupName} from '../dist/board.js';
import {readyGame} from './ready-game.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {RULES} from '../dist/rules.js';
import {BOARD,dispatch,marketPercent,mortgageValue,releaseCost,rent} from '../dist/engine.js';
import {localGame} from '../dist/game-adapter.js';
import {CommandGate} from '../dist/command-gate.js';
import {encodeSave,parseSave,portfolio} from '../dist/storage.js';

const game=()=>readyGame(['Ada','Efe'],'world',true,()=>.99);
const rollThree=()=>{
 const values=[.01,.2];
 return ()=>values.shift();
};

test('Kural nesnesi ve içindeki tüm tablolar salt okunur',()=>{
 assert.throws(()=>{RULES.startingCash=0},TypeError);
 for(const table of Object.values(RULES).filter(Array.isArray)){
  assert.throws(()=>{table[0]=99},TypeError);
 }
});

test('Yerel ve online oyunda başlangıç sermayesi, geçiş geliri ve satın alma aynı',()=>{
 const s=game();
 assert.deepEqual(s.players.map(p=>p.cash),[1500,1500]);
 s.players[0].pos=38;
 const local=localGame(s,()=>{},rollThree());
 const online=new CommandGate('game',s,rollThree());
 for(const [expectedVersion,type] of ['roll','buy'].entries()){
  const action={type};
  const result=online.handle(0,{gameId:'game',requestId:'request-'+type,expectedVersion,action});
  assert.equal(result.ok,true);
  assert.deepEqual(local.send(action).state,online.snapshot());
  assert.equal(online.snapshot().players[0].cash,type==='roll'?1700:1630);
 }
});

test('Grup bonusu, bina kiraları, pazarın üçer turluk aşamaları ve aşağı yuvarlama',()=>{
 const s=game();
 s.assets[1].owner=0;
 assert.equal(rent(s,1),6);
 s.assets[3].owner=0;
 assert.deepEqual([0,1,2,3,4,5].map(level=>{
  s.assets[1].level=level;
  return rent(s,1);
 }),[12,24,48,90,138,192]);
 assert.deepEqual(Array.from({length:10},(_,i)=>marketPercent({...s,round:i+1})),
  [100,100,100,120,120,120,80,80,80,100]);
 s.round=7;
 assert.equal(rent(s,1),153);
 s.market=false;
 assert.equal(rent(s,1),192);
});

test('Ulaşım ve hizmet kirası yalnızca etkin mülkleri sayar, pazardan etkilenmez',()=>{
 const s=game();
 s.round=4;
 s.dice=[3,4];
 assert.deepEqual([5,15,25,35].map(id=>{
  s.assets[id].owner=0;
  return rent(s,5);
 }),[20,45,95,180]);
 s.assets[12].owner=s.assets[28].owner=0;
 assert.equal(rent(s,12),63);
 s.assets[28].mortgaged=true;
 assert.equal(rent(s,12),28);
 assert.equal(rent(s,28),0);
});

test('Sekiz grupta bina maliyeti, satış geliri ve portföyün bina payı',()=>{
 for(const [i,cost] of [60,80,100,120,150,170,190,220].entries()){
  const s=game();
  s.phase='manage';
  const group=BOARD.filter(t=>t.group===i+1);
  for(const t of group)s.assets[t.id].owner=0;
  const tile=group[0].id;
  const built=dispatch(s,{type:'build',actor:0,tile});
  assert.equal(built.players[0].cash,1500-cost);
  assert.equal(portfolio(built,0).propertyValue-portfolio(s,0).propertyValue,cost/2);
  assert.equal(dispatch(built,{type:'sell',actor:0,tile}).players[0].cash,1500-cost/2);
 }
});

test('İpotek ve yukarı yuvarlanan kaldırma bedeli, şema 1 kaydıyla korunur',()=>{
 assert.deepEqual([1,3,5].map(id=>[mortgageValue(id),releaseCost(id)]),[[35,39],[45,50],[100,110]]);
 const s=game();
 s.phase='manage';
 s.assets[1].owner=0;
 const pledged=dispatch(s,{type:'mortgage',actor:0,tile:1});
 const saved=parseSave(encodeSave(pledged));
 assert.equal(saved.schema,1);
 assert.deepEqual(saved.state,pledged);
 assert.equal(portfolio(saved.state,0).net,1535);
 assert.equal(dispatch(saved.state,{type:'unmortgage',actor:0,tile:1}).players[0].cash,1496);
});

test('Türkiye haritasında sekiz setin sırası, 22 mülk ve en pahalı iki şehir',()=>{
 const cities=BOARD.filter(t=>t.kind==='property');
 const sets=[
  ['Güney Marmara','Balıkesir','Çanakkale'],
  ['Trakya','Edirne','Kırklareli','Tekirdağ'],
  ['Karadeniz','Trabzon','Samsun','Karabük'],
  ['İç Anadolu','Çankırı','Sivas','Kayseri'],
  ['Güneydoğu Anadolu','Gaziantep','Şanlıurfa','Diyarbakır'],
  ['Akdeniz','Antalya','Mersin','Adana'],
  ['Ege','İzmir','Aydın','Muğla'],
  ['Metropol','Ankara','İstanbul']
 ];
 assert.equal(cities.length,22);
 assert.deepEqual(cities.map(t=>[t.group,groupName('tr',t.group),t.tr]),
  sets.flatMap(([set,...names],i)=>names.map(name=>[i+1,set,name])));
 assert.deepEqual(cities.sort((a,b)=>b.price-a.price).slice(0,2).map(t=>[t.tr,t.price]),[['İstanbul',400],['Ankara',360]]);
});
