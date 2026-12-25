import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createService} from '../server.mjs';

async function until(fn){
 for(let i=0;i<1800;i++){const x=fn();if(x)return x;await sleep(10);}
 throw Error('Timed out waiting for Arena state');
}
test('two sockets share an auction, resume, select coaches, ready and see the same match',async()=>{
 let seed=8912;const rng=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32);
 const server=createService(rng,()=>performance.now(),.015);
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const addr='127.0.0.1:'+server.address().port;
 const clients=[];
 async function connect(first){
  const ws=new WebSocket('ws://'+addr+'/arena-ws',{origin:'http://'+addr});
  const c={ws,events:[],errors:0};
  clients.push(c);
  ws.on('message',raw=>{
   const p=JSON.parse(raw);c.events.push(p);
   if(p.type==='state')c.state=p;
   if(p.type==='session')c.session=p;
   if(p.type==='error')c.errors++;
  });
  await once(ws,'open');ws.send(JSON.stringify(first));await until(()=>c.state);return c;
 }
 const call=(c,op,value,rev=c.state.rev)=>c.ws.send(JSON.stringify({type:'act',op,value,rev}));
 let a,b;
 const same=()=>until(()=>a.state?.rev===b.state?.rev&&a.state);
 async function step(seat,op,value){
  const s=await same();call([a,b][seat],op,value);
  return until(()=>a.state.rev>s.rev&&a.state.rev===b.state.rev&&a.state);
 }
 try{
  a=await connect({type:'create',theme:'legend',mode:'surprise',teamName:'  Kuzey & Yıldız  '});
  assert.equal(a.state.phase,'waiting');
  b=await connect({type:'join',code:a.state.code,teamName:'Sahil FK'});
  assert.notEqual(a.session.token,b.session.token);
  const s=await same();
  assert.deepEqual(s.g.clubs.map(c=>c.name),['Kuzey & Yıldız','Sahil FK']);
  assert.deepEqual(b.state.g.clubs.map(c=>c.name),s.g.clubs.map(c=>c.name));
  assert.equal(s.g.list.length,16);assert.ok(s.g.list.every(p=>!('name' in p)));assert.ok(!JSON.stringify(s).includes(a.session.token));
  let errors=b.errors;call(b,'start',null);await until(()=>b.errors>errors);assert.equal((await same()).phase,'waiting');
  const start=await step(0,'start');const t=start.g.lot.turn;
  const wrong=[a,b][1-t];errors=wrong.errors;call(wrong,'bid',0);await until(()=>wrong.errors>errors);
  assert.equal((await same()).g.lot.price,0);
  const offered=await step(t,'bid',0);assert.equal(offered.g.lot.price,10);
  const next=await step(1-t,'bid',4);assert.equal(next.g.lot.price,14);
  const sold=await step(t,'pass');assert.equal(sold.last.price,14);assert.equal(sold.g.clubs[1-t].cash,186);
  errors=a.errors;call(a,'next',null,next.rev);await until(()=>a.errors>errors);await until(()=>a.state.phase==='bid'&&b.state.phase==='bid');
  assert.deepEqual(a.state.g.lot,b.state.g.lot);
  assert.deepEqual(a.state.last,b.state.last);
  assert.equal(a.state.g.i,1);

  const session=b.session;b.ws.close();await until(()=>a.state.connected[1]===false);
  b=await connect({type:'resume',code:session.code,token:session.token,teamName:'Değişmemeli'});
  await same();assert.equal(b.state.seat,1);assert.equal(b.state.last.price,14);assert.equal(b.state.g.clubs[1].name,'Sahil FK');

  for(let rounds=0;(await same()).phase!=='coach';rounds++){
   if(rounds===8||rounds===16||rounds===24||rounds===32||rounds===40)await sleep(1080);
   const q=await same();if(q.phase==='coach')break;
   if(q.phase==='bid'){
    const after=await step(q.g.lot.turn,'pass');
    assert.notEqual(after.phase,'sale');
    assert.deepEqual(after.g.lot,b.state.g.lot);
    if(after.g.i!==q.g.i){
     assert.equal(after.last.reason,'Satılmadı');
     assert.deepEqual(after.last,b.state.last);
     assert.equal(after.g.log[q.g.i].card.name,q.g.lot.card.name);
     assert.ok(after.g.list.slice(after.g.i).every(p=>!('name' in p)));
    }
   }
   else assert.fail(q.phase);
   assert.ok(rounds<60);
  }
  assert.equal(a.state.g.log.length,16);
  assert.equal(a.state.last.reason,'Satılmadı');
  assert.deepEqual(a.state.g.log,b.state.g.log);
  const pool=(await same()).staff.pool;
  await step(0,'coach',pool[0]);assert.deepEqual((await same()).staff.picks,[null,null]);
  const clash=await step(1,'coach',pool[0]);assert.equal(clash.staff.mode,'auction');
  const turn=clash.staff.turn;await step(turn,'coachBid',1);await step(1-turn,'coachBid',3);
  const award=await step(turn,'coachPass');assert.equal(award.staff.paid,4);
  await step(turn,'coach',pool[1]);assert.equal((await same()).staff.mode,'ready');
  const initial=(await same()).rev;
  const onlyOne=await step(0,'ready',true);assert.equal(onlyOne.phase,'coach');assert.deepEqual(onlyOne.staff.ready,[true,false]);
  call(a,'ready',true,initial);
  const undone=await step(0,'ready',false);
  assert.deepEqual(undone.staff.ready,[false,false]);
  const priorErrors=a.errors+b.errors;
  call(a,'ready',true,undone.rev);call(b,'ready',true,undone.rev);
  const live=await until(()=>a.events.find(m=>m.type==='state'&&m.phase==='match'));
  assert.equal(live.rev,undone.rev+2);
  assert.equal(a.errors+b.errors,priorErrors);
  assert.deepEqual(live.ready,[true,true]);
  assert.equal(live.quick,true);assert.equal(live.match.rules.players,5);
  assert.equal(live.match.frame.players.length,10);
  assert.equal(live.match.ledger.home.starters.length,5);assert.equal(live.match.ledger.home.bench.length,0);
  assert.ok(live.teams.every(c=>c.coachName));
  await step(0,'pause11',true);const paused=(await same()).match.frame.time;
  await sleep(300);assert.equal(a.state.match.frame.time,paused);
  const resumed=b.session;b.ws.close();await until(()=>a.state.connected[1]===false);
  b=await connect({type:'resume',code:resumed.code,token:resumed.token});
  assert.equal(b.state.match.frame.time,paused);assert.equal(b.state.match.ledger.away.starters.length,5);
  await step(0,'rate11','60');await step(0,'pause11',false);
  await until(()=>a.state.phase==='done'&&b.state.phase==='done');
  assert.deepEqual(a.state.match.frame,b.state.match.frame);
  assert.deepEqual(a.state.match.stats,b.state.match.stats);
  assert.deepEqual(a.state.match.shootout,b.state.match.shootout);
  assert.equal(a.state.match.frame.period,'ended');
  assert.ok(a.state.match.ledger.home.starters.every(p=>p.rating!==null));
  if(a.state.match.frame.score.home===a.state.match.frame.score.away)assert.notEqual(a.state.match.shootout.score[0],a.state.match.shootout.score[1]);
 }finally{
  for(const c of clients)c.ws.terminate();await server.shutdown();
 }
});
