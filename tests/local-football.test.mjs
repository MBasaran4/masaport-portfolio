import test from 'node:test';
import assert from 'node:assert/strict';
import {draft,legal,pick,play,defaultMatchTactics} from '../src/auction/local/beta.mjs';
import {create} from '../src/auction/football.mjs';
test('snake, unique squads, legal budget, tactics and full time',()=>{
 const g=draft(create(()=>.42).clubs);
 assert.equal(g.pool.length,60);
 for(let n=0;n<36;n++){
  assert.equal(g.turn,[0,1,1,0][n%4]);
  const id=g.pool.find(c=>legal(g,c)).id;
  assert.ok(pick(g,id));assert.ok(!pick(g,id));
 }
 assert.equal(new Set(g.clubs.flatMap(c=>c.squad.map(p=>p.id))).size,36);
 for(const c of g.clubs){assert.equal(c.squad.length,18);assert.ok(c.cash>=0)}
 const game=play(g.clubs,[{press:85},{press:25}]);
 assert.equal(game.frame.players.length,22);
 assert.equal(game.press(),85);
 for(let i=0;i<34000&&game.frame.period!=='ended';i++)game.step();
 assert.equal(game.frame.period,'ended');
});
test('small pitch produces varied chances rather than holding the ball through open shooting windows',()=>{
 let shots=0,goals=0;
 for(let seed=1;seed<=4;seed++){
  const d=draft([{name:'A'},{name:'B'}]);
  for(let i=0;i<36;i++){const a=d.pool.filter(p=>legal(d,p));assert.ok(pick(d,a[(seed*7+i*11)%a.length].id))}
  const clubs=d.clubs.map(c=>({...c,squad:['KL','SV','OS','FV'].flatMap((k,i)=>c.squad.filter(p=>p.pos===k).slice(0,[1,1,2,1][i]))}));
  const game=play(clubs,[{},{}]);let count=0;
  while(game.frame.period!=='ended'){const f=game.step();for(const e of f.events){if(e.type==='shot')shots++;if(e.type==='goal'){count++;goals++;}}}
  assert.equal(count,game.frame.score.home+game.frame.score.away);
 }
 assert.ok(shots>=24&&shots<=80,'four quick matches should have varied shooting opportunities');
 assert.ok(goals>=4&&goals<=20,'goals should remain earned and variable');
});

test('full pitch preparation and contact pressure retain real goals while reducing rushed shot attempts',()=>{
 let shots=0,goals=0;
 for(const seed of [1,2]){
  const d=draft([{name:'A'},{name:'B'}]);
  for(let i=0;i<36;i++){const a=d.pool.filter(p=>legal(d,p));assert.ok(pick(d,a[(seed*7+i*11)%a.length].id))}
  const game=play(d.clubs,[{...defaultMatchTactics},{...defaultMatchTactics}]);let matchGoals=0;
  while(game.frame.period!=='ended')for(const e of game.step().events){if(e.type==='shot')shots++;if(e.type==='goal'){goals++;matchGoals++}}
  assert.equal(matchGoals,game.frame.score.home+game.frame.score.away);
 }
 assert.ok(shots>=35&&shots<=70,'shot count should stay within the calibrated fixture range');
 assert.ok(goals>=2&&goals<=12,'do not suppress goals or inflate finishing');
});
