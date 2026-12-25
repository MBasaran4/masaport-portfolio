import test from 'node:test';
import assert from 'node:assert/strict';
import {readyGame} from './ready-game.mjs';
import {canChange,dispatch,BOARD} from '../dist/engine.js';
import {upgradeCost} from '../dist/rules.js';

for(const [map,group,base] of [['tr',3,100],['world',8,220]]){
 test(map+' charges each target level separately and keeps flat resale',()=>{
  const tiles=BOARD.filter(t=>t.group===group).map(t=>t.id);
  const tile=tiles[0];
  for(let level=1;level<=5;level++){
   const s=readyGame(['Ada','Can'],map,false);
   const actor=s.active;
   s.phase='manage';
   for(const id of tiles)Object.assign(s.assets[id],{owner:actor,level:level-1});
   const cost=base*level;
   assert.equal(upgradeCost(group,level),cost);
   s.players[actor].cash=cost-1;
   const before=structuredClone(s);
   assert.equal(canChange(s,tile,1),false);
   assert.throws(()=>dispatch(s,{actor,type:'build',tile}));
   assert.deepEqual(s,before);
   s.players[actor].cash=cost;
   assert.ok(canChange(s,tile,1));
   const built=dispatch(s,{actor,type:'build',tile});
   assert.equal(built.players[actor].cash,0);
   assert.equal(built.assets[tile].level,level);
   const sold=dispatch(built,{actor,type:'sell',tile});
   assert.equal(sold.players[actor].cash,base/2);
   assert.equal(sold.assets[tile].level,level-1);
  }
 });
}
