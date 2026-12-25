import test from 'node:test';
import assert from 'node:assert/strict';
import {readyGame} from './ready-game.mjs';
import {BOARD,groupName,citySlot} from '../dist/board.js';
import {tileName,dispatch,canChange} from '../dist/engine.js';
import {encodeSave,parseSave} from '../dist/storage.js';
import {packModels} from '../art/landmarks/pack.mjs';

const cities=BOARD.filter(t=>t.group);
test('World geographic sets keep the two highest slots and their respective models',()=>{
 const s=readyGame(['Ada','Can'],'world',false);
 assert.equal(s.worldLayout,2);
 const expected=[
 ['Asya–Okyanusya','Singapur','Sydney'],
 ['Orta Avrupa','Prag','Budapeşte','Viyana'],
 ['İberya','Lizbon','Porto','Valensiya'],
 ['Avrupa Ovası','Amsterdam','Berlin','Varşova'],
 ['Akdeniz','Atina','Roma','Barselona'],
 ['Doğu Asya','Seul','Hong Kong','Tokyo'],
 ['Kuzey Amerika','Los Angeles','Toronto','New York'],
 ['Batı Avrupa','Londra','Paris']];
 assert.deepEqual(cities.map(t=>[t.group,groupName(s,t.group),tileName(s,t.id)]),
  expected.flatMap(([set,...names],i)=>names.map(n=>[i+1,set,n])));
 assert.deepEqual([...cities].sort((a,b)=>b.price-a.price).slice(0,2).map(t=>[t.world,t.price]),[['Paris',400],['Londra',360]]);
 assert.deepEqual(packModels(),{});
 s.phase='manage';
 const actor=s.active;
 s.assets[39].owner=actor;
 assert.equal(canChange(s,39,1),false);
 s.assets[37].owner=actor;
 assert.equal(canChange(s,39,1),true);
 const built=dispatch(s,{type:'build',tile:39,actor});
 assert.equal(canChange(built,39,1),false);
 assert.equal(built.players[actor].cash,s.players[actor].cash-220);
 assert.equal(parseSave(encodeSave(built)).state.worldLayout,2);
});
test('Unversioned World saves and snapshots retain all original city identities',()=>{
 const s=readyGame(['Ada','Can'],'world',false);
 delete s.worldLayout;
 s.phase='manage';
 Object.assign(s.assets[39],{owner:0,level:5});
 Object.assign(s.assets[37],{owner:0,level:5});
 const restored=parseSave(encodeSave(s)).state;
 assert.deepEqual(restored,s);
 const original='Porto|Valensiya|Prag|Budapeşte|Varşova|Lizbon|Atina|Seul|Viyana|Berlin|Toronto|Amsterdam|Roma|Barselona|Singapur|Hong Kong|Sydney|Los Angeles|Tokyo|Londra|Paris|New York'.split('|');
 assert.deepEqual(cities.map(t=>tileName(restored,t.id)),original);
 assert.equal(groupName(restored,8),'Grup 8');
 assert.deepEqual(packModels(),{});
 assert.throws(()=>parseSave(encodeSave({...s,worldLayout:99})));
});
