
import test from 'node:test';
import assert from 'node:assert/strict';
import {marketMinimumBudget,legal,plan433,defaultMatchTactics} from '../src/auction/local/beta.mjs';
import {createService} from '../server.mjs';
import {WebSocket} from 'ws';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
async function until(f,ms=8000){const deadline=Date.now()+ms;while(Date.now()<deadline){const v=f();if(v)return v;await sleep(10)}throw Error('Tactical state timeout')}
test('online 11v11 uses one authoritative draft and match, validates seat and resumes',async()=>{
 const server=createService(Math.random,()=>performance.now(),.1);server.listen(0,'127.0.0.1');await once(server,'listening');
 const addr='127.0.0.1:'+server.address().port, clients=[];
 async function connect(msg){
  const ws=new WebSocket('ws://'+addr+'/arena-ws',{origin:'http://'+addr}),c={ws,errors:0};clients.push(c);
  ws.on('message',raw=>{const p=JSON.parse(raw);if(p.type==='state')c.state=p;if(p.type==='session')c.session=p;if(p.type==='error')c.errors++});
  await once(ws,'open');ws.send(JSON.stringify(msg));return c;
 }
 let a,b;const sync=()=>until(()=>a.state&&b.state&&a.state.rev===b.state.rev&&a.state);
 const call=(c,op,value,rev=c.state.rev)=>c.ws.send(JSON.stringify({type:'act',op,value,rev}));
 async function act(seat,op,value){const s=await sync();call([a,b][seat],op,value);return until(()=>a.state.rev>s.rev&&a.state.rev===b.state.rev&&a.state)}
 try{
  const invalid=await connect({type:'create',format:'tactical',budget:marketMinimumBudget()-1,teamName:'Bad'});
  await until(()=>invalid.errors);assert.equal(invalid.state,undefined);invalid.ws.close();
  a=await connect({type:'create',format:'tactical',budget:650,teamName:'Kuzey'});await until(()=>a.state);
  assert.equal(a.state.format,'tactical');assert.equal(a.state.phase,'waiting');
  b=await connect({type:'join',code:a.state.code,teamName:'Güney'});await sync();
  let s=await act(0,'start',null);assert.equal(s.phase,'draft');assert.equal(s.draft.pool.length,364);
  const wrong=[a,b][1-s.draft.turn];call(wrong,'pick',s.draft.pool.find(p=>legal(s.draft,p)).id);await until(()=>wrong.errors);
  for(let i=0;i<36;i++){
   s=await sync();const p=s.draft.pool.find(p=>legal(s.draft,p));assert.ok(p);
   s=await act(s.draft.turn,'pick',p.id);
  }
  assert.equal(s.phase,'tactics');assert.equal(s.draft.clubs[0].squad.length,18);assert.equal(s.draft.clubs[1].squad.length,18);
  const payload=c=>{const p=plan433(c);return {shape:p.shape,slots:p.slots.map(x=>x.id),cells:p.cells,jobs:{},tactics:{...defaultMatchTactics}}};
  let bad=payload(s.draft.clubs[0]);bad.slots[0]=bad.slots[1];const ec=a.errors;call(a,'ready11',bad);await until(()=>a.errors>ec);
  const ready=await act(0,'ready11',payload(s.draft.clubs[0]));assert.deepEqual(ready.ready,[true,false]);assert.equal(b.state.ownPlan,null);
  call(b,'ready11',payload(s.draft.clubs[1]));await until(()=>a.state.phase==='match'&&b.state.phase==='match');
  s=await sync();assert.deepEqual(s.match.frame.score,b.state.match.frame.score);assert.equal(s.match.frame.players.length,22);
  call(a,'pause11',true);await until(()=>a.state.match.paused&&b.state.match.paused);
  const time=a.state.match.frame.time;await sleep(250);assert.equal(a.state.match.frame.time,time);
  const e=b.errors;call(b,'pause11',false);await until(()=>b.errors>e);assert.ok(a.state.match.paused);
  call(b,'tactics11',{press:80});await until(()=>a.state.match.controls.away.tactics.pending?.press===80);
  const session=b.session;b.ws.close();await until(()=>!a.state.connected[1]);
  b=await connect({type:'resume',code:session.code,token:session.token});await sync();assert.equal(b.state.seat,1);assert.equal(b.state.match.frame.time,time);
  call(a,'rate11','60');await until(()=>a.state.match.rate==='60');call(a,'pause11',false);
  await until(()=>a.state.match.frame.time>time+5);
  await until(()=>a.state.match.controls.away.tactics.current.press===80);
  s=await sync();assert.deepEqual(s.match.frame,b.state.match.frame);assert.deepEqual(s.match.stats,b.state.match.stats);
 }finally{for(const c of clients)c.ws.terminate();await server.shutdown()}
});


test('authoritative tactical room reaches full time with real stats and substitutions',async()=>{
 const {createTactical,applyTactical,advanceTactical,tacticalView}=await import('../src/auction/tactical-online.mjs');
 const t=createTactical(['A','B'],650);
 applyTactical(t,0,'start',null);
 while(t.draft.turn!==null){const p=t.draft.pool.find(p=>legal(t.draft,p));applyTactical(t,t.draft.turn,'pick',p.id)}
 for(let i=0;i<2;i++){const p=plan433(t.draft.clubs[i]);applyTactical(t,i,'ready11',{shape:p.shape,slots:p.slots.map(q=>q.id),cells:p.cells,jobs:{},tactics:{...defaultMatchTactics}})}
 let view=tacticalView(t,0),clock=t.match.lastTick;
 const sub=view.match.controls.home.options,entry=Object.entries(sub).find(([,list])=>list.length>0);
 assert.ok(entry);applyTactical(t,0,'sub11',{out:Number(entry[0]),in:entry[1][0].number});
 applyTactical(t,1,'shout11','press');applyTactical(t,0,'rate11','60');
 let frames=0,sawGoal=false,last=0;
 while(t.phase==='match'){
  clock+=200;advanceTactical(t,true,clock,.01);
  assert.ok(++frames<4000);
  const f=t.match.p.frame;assert.ok(f.time>=last);last=f.time;
  if(t.match.lastGoal)sawGoal=true;
 }
 view=tacticalView(t,0);const away=tacticalView(t,1);
 assert.equal(view.phase,'done');assert.equal(view.match.frame.period,'ended');
 assert.deepEqual(view.match.frame,away.match.frame);assert.deepEqual(view.match.stats,away.match.stats);
 assert.ok(view.match.ledger.changes.some(c=>c.reason==='manual_manager_request'&&c.side==='home'));
 assert.ok(view.match.ledger.changes.filter(c=>c.side==='home').length<=5);
 assert.ok(view.match.ledger.changes.filter(c=>c.side==='away').length<=5);
 for(const side of ['home','away']){
  const roster=view.match.ledger[side];assert.equal(roster.starters.length+roster.bench.length,18);
  assert.equal(roster.starters.concat(roster.bench).reduce((a,p)=>a+p.goals,0),view.match.frame.score[side]);
 }
 assert.equal(sawGoal,view.match.frame.score.home+view.match.frame.score.away>0);
 assert.ok(view.match.seq>0);assert.ok(view.match.log.length<=150);
});
