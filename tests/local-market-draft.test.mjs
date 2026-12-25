import test from 'node:test';
import assert from 'node:assert/strict';
import {marketValue,marketMinimumBudget,marketDraft,legal,pick,quota} from '../src/auction/local/beta.mjs';

test('market values use millions and starting budgets are equal and feasible',()=>{
 const clubs=[{name:'A'},{name:'B'}],minimum=marketMinimumBudget();
 assert.ok(minimum>0&&minimum<650);
 assert.throws(()=>marketDraft(clubs,minimum-1));
 for(const budget of [minimum,450,650,900,1200]){
  const g=marketDraft(clubs,budget);assert.equal(g.format,'market');
  assert.equal(g.pool.length,364);assert.equal(g.clubs[0].cash,budget);assert.equal(g.clubs[1].cash,budget);
  assert.ok(g.pool.every(p=>p.cost===marketValue(p)&&Number.isInteger(p.cost)&&p.cost>=3));
  assert.ok(Math.max(...g.pool.map(p=>p.cost))>Math.min(...g.pool.map(p=>p.cost)));
 }
});

test('every permitted market pick preserves a complete 18-player squad for both teams',()=>{
 for(const budget of [marketMinimumBudget(),450,650,900,1200]){
  for(let seed=0;seed<6;seed++){
   const g=marketDraft([{name:'A'},{name:'B'}],budget);
   for(let i=0;i<36;i++){
    const available=g.pool.filter(p=>legal(g,p));
    assert.ok(available.length,'market draft deadlock at '+budget+' / '+i);
    const sorted=available.sort((a,b)=>seed===0?b.cost-a.cost:seed===1?a.cost-b.cost:0);
    const chosen=sorted[seed<=1?0:(seed*17+i*13)%sorted.length];
    assert.ok(pick(g,chosen.id));
   }
   assert.equal(g.turn,null);
   assert.equal(new Set(g.clubs.flatMap(c=>c.squad.map(p=>p.id))).size,36);
   for(const c of g.clubs){
    assert.equal(c.squad.length,18);assert.ok(c.cash>=0);
    assert.equal(c.cash+c.squad.reduce((sum,p)=>sum+p.cost,0),budget);
    assert.ok(c.squad.some(p=>p.pos==='KL'));
   }
  }
 }
});
