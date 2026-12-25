import test from 'node:test';
import assert from 'node:assert/strict';
import {draft,legal,pick,play,plan433,swap433,setJob,roleOptions,moveGrid,reshape} from '../src/auction/local/beta.mjs';
const g=draft([{name:'A'},{name:'B'}]);
while(g.turn!==null)pick(g,g.pool.find(p=>legal(g,p)).id);
test('433 plans keep squads independent and validate roles, slots and locks',()=>{
 const before=JSON.stringify(g.clubs),a=plan433(g.clubs[0]),b=plan433(g.clubs[1]);
 const sub=a.slots[11];
 assert.ok(!swap433(a,0,11)&&!swap433(a,-1,3));
 assert.ok(!setJob(a,1,'link')&&setJob(a,1,'overlap'));
 assert.ok(swap433(a,1,4));assert.equal(a.jobs[a.slots[4].id],'overlap');
 assert.ok(swap433(a,4,2));assert.ok(!a.jobs[a.slots[2].id]);
 assert.ok(swap433(a,1,11));assert.equal(a.slots[1],sub);
 assert.equal(play(g.clubs,[{},{}],[a,b]).frame.players[1].playerName,sub.name);
 a.ready=true;assert.ok(!swap433(a,1,11)&&!setJob(a,1,'overlap'));
 assert.equal(JSON.stringify(g.clubs),before);
});
test('unassigned plans preserve the same seed and movement; roles and transitions affect real positions',()=>{
 function sample(slot,job,counter=false){
  const plans=g.clubs.map(plan433);
  if(job)assert.ok(setJob(plans[0],slot,job));
  plans[0].counter=counter;
  const game=play(g.clubs,[{},{}],slot===-1?undefined:plans);
  const points=[];
  for(let i=0;i<400;i++)points.push(game.step().players.slice(0,11).map(p=>[p.x,p.y]));
  return {seed:game.seed,points};
 }
 const base=sample(-1);assert.deepEqual(sample(0),base);
 for(const [i,j,k] of [[1,'overlap'],[9,'link'],[0,null,true]]){
  const s=sample(i,j,k);assert.equal(s.seed,base.seed);
  const changed=s.points.filter((row,t)=>row.some(([x,y],n)=>(k||i===n)&&Math.hypot(x-base.points[t][n][0],y-base.points[t][n][1])>.1)).length;
  console.log(j||'counter',changed);assert.ok(changed>0);
 }
});
test('role catalog follows field positions and preserves only compatible assignments',()=>{
 const p=plan433(g.clubs[0]);
 for(const i of [0,1,2,5,8,9])assert.ok(roleOptions(p,i).length>=3);
 assert.ok(setJob(p,1,'invertedFB'));
 assert.ok(!setJob(p,9,'invertedFB'));
 assert.ok(setJob(p,9,'poacher'));
 assert.ok(moveGrid(p,9,1));
 assert.ok(!p.jobs[p.slots[9].id]);
 assert.ok(roleOptions(p,9).some(r=>r.key==='inside'));
 assert.ok(setJob(p,9,'wideCross'));
 assert.ok(!setJob(p,11,'wideCross'));
 assert.ok(reshape(p,'4-3-3'));assert.ok(!p.jobs[p.slots[9].id]);
});
test('new selected role profiles produce different real movement, without changing player skill or seed',()=>{
 function sample(slot,key){
  const plans=g.clubs.map(plan433);
  if(key)assert.ok(setJob(plans[0],slot,key));
  const game=play(g.clubs,[{},{}],plans),rows=[];
  for(let i=0;i<600;i++){const f=game.step();rows.push(f.players.find(p=>p.teamSide==='home'&&p.playerNumber===plans[0].numbers[plans[0].slots[slot].id]));}
  return {seed:game.seed,rows};
 }
 for(const [slot,key] of [[0,'sweeper'],[1,'invertedFB'],[2,'coverCB'],[5,'boxToBox'],[8,'wideCross'],[9,'poacher']]){
  const a=sample(slot),b=sample(slot,key);
  assert.equal(a.seed,b.seed);
  const different=b.rows.filter((v,i)=>v&&a.rows[i]&&Math.hypot(v.x-a.rows[i].x,v.y-a.rows[i].y)>.1).length;
  assert.ok(different>0,key+' must change movement');console.log(key,different);
 }
});
