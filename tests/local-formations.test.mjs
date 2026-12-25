import test from 'node:test';
import assert from 'node:assert/strict';
import {draft,legal,pick,plan433,swap433,formations,reshape,play} from '../src/auction/local/beta.mjs';
function teams(seed){
 const g=draft([{name:'A'},{name:'B'}]);
 for(let i=0;i<36;i++){
  assert.equal(g.turn,[0,1,1,0][i%4]);
  const choices=g.pool.filter(p=>legal(g,p)).sort((a,b)=>b.cost-a.cost);
  assert.ok(pick(g,choices[seed<0?0:seed===0?choices.length-1:(seed*i+7)%choices.length].id));
 }
 assert.equal(g.turn,null);
 assert.equal(new Set(g.clubs.flatMap(c=>c.squad.map(p=>p.id))).size,36);
 for(const c of g.clubs){assert.equal(c.squad.length,18);assert.ok(c.cash>=0);assert.equal(c.squad.filter(p=>p.pos==='KL').length,2)}
 return g.clubs;
}
test('budget holds for stars first, cheap first and mixed drafts',()=>{for(let i=-1;i<14;i++)teams(i)});
test('formation roles, bench, shirts and independent kickoff positions',()=>{
 const clubs=teams(3),plans=clubs.map(plan433),[p,q]=plans,other=JSON.stringify(q);
 const reserve=p.slots[11];assert.ok(swap433(p,1,11));assert.ok(!swap433(p,0,2));
 const starts=new Set;
 for(const name of Object.keys(formations)){
  assert.ok(reshape(p,name));
  const frame=play(clubs,[{},{}],plans).frame,team=frame.players.filter(v=>v.teamSide==='home');
  assert.equal(team.length,11);
  assert.equal(new Set(team.map(v=>v.playerNumber)).size,11);
  assert.equal(team.find(v=>v.playerName===reserve.name).playerNumber,12);
  assert.ok(p.slots.slice(11).every(x=>!team.some(v=>v.playerName===x.name)));
  assert.deepEqual(team.map(v=>v.roleName),formations[name].roles);
  starts.add(JSON.stringify(team.map(v=>[v.x,v.y])));
 }
 assert.equal(starts.size,6);assert.equal(JSON.stringify(q),other);
 assert.ok(!reshape(p,'bad'));p.ready=true;assert.ok(!reshape(p,'4-3-3'));
});