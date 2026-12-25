import test from 'node:test';
import assert from 'node:assert/strict';
import {draft,legal,pick,playerProfile,skills,play,plan433,playerDatabaseInfo,marketDraft} from '../src/auction/local/beta.mjs';

test('expanded demo pool has 364 unique fictional cards and complete profiles',()=>{const classic=draft([{name:'A'},{name:'B'}]),expanded=draft([{name:'A'},{name:'B'}],'expanded');assert.equal(classic.pool.length,60);assert.equal(expanded.pool.length,364);assert.equal(new Set(expanded.pool.map(p=>p.id)).size,364);assert.deepEqual(expanded.pool.slice(0,60),classic.pool);for(const p of expanded.pool){const profile=playerProfile(p);assert.equal(Object.keys(profile.attributes).length,46);assert.ok(profile.roles.every(r=>r.score>=1&&r.score<=99));}});
test('expanded pool supports complete legal drafts for different selection patterns',()=>{
 for(let seed=0;seed<40;seed++){
  const g=draft([{name:'A'},{name:'B'}],'expanded');
  for(let i=0;i<36;i++){const choices=g.pool.filter(p=>legal(g,p));assert.ok(choices.length,'draft must not deadlock');
   const ranked=choices.sort((a,b)=>seed===0?b.cost-a.cost:seed===1?a.cost-b.cost:0);
   assert.ok(pick(g,ranked[(seed===0||seed===1)?0:(seed*17+i*13)%ranked.length].id));}
  assert.equal(g.turn,null);assert.equal(new Set(g.clubs.flatMap(c=>c.squad.map(p=>p.id))).size,36);
  for(const c of g.clubs)assert.ok(c.cash>=0&&c.squad.length===18);
  if(seed===7){const game=play(g.clubs,[{},{}],g.clubs.map(plan433));for(let n=0;n<500;n++)game.step();assert.ok(Number.isFinite(game.frame.ball.x));}
 }
});
test('demo pool has enough players in each position for tournaments',()=>{const g=marketDraft([{name:'A'},{name:'B'}],650);for(const [pos,n] of Object.entries({KL:40,SV:124,OS:116,FV:84}))assert.equal(g.pool.filter(p=>p.pos===pos).length,n);assert.ok(new Set(g.pool.map(p=>p.cost)).size>10);});
