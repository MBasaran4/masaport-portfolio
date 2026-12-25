import test from 'node:test';
import assert from 'node:assert/strict';
import {matchTacticGroups,tacticTradeoff,defaultMatchTactics} from '../src/auction/local/beta.mjs';

test('every tactical choice has a distinct advantage and disadvantage with a safe numerical fallback',()=>{
 const fields=matchTacticGroups.flatMap(g=>g.fields);
 assert.equal(fields.length,12);
 assert.equal(fields.reduce((n,f)=>n+f.options.length,0),35);
 for(const f of fields){
  const pairs=f.options.map(([value])=>tacticTradeoff(f.key,value));
  assert.ok(pairs.every(x=>x?.advantage?.length>8&&x?.disadvantage?.length>8&&x.advantage!==x.disadvantage),f.key);
  assert.equal(new Set(pairs.map(x=>x.advantage)).size,pairs.length,f.key+' advantage');
  assert.equal(new Set(pairs.map(x=>x.disadvantage)).size,pairs.length,f.key+' disadvantage');
  assert.ok(tacticTradeoff(f.key,defaultMatchTactics[f.key]));
 }
 const high=tacticTradeoff('tempo',80),low=tacticTradeoff('tempo',30);
 assert.match(high.advantage,/hızlı/i);assert.match(high.disadvantage,/top kayb/i);
 assert.notDeepEqual(low,high);
 assert.deepEqual(tacticTradeoff('tempo',77),high);
 assert.notDeepEqual(tacticTradeoff('counter',true),tacticTradeoff('counter',false));
 assert.equal(tacticTradeoff('invalid','balanced'),null);
});
