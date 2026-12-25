
import test from 'node:test';
import assert from 'node:assert/strict';
import * as b from '../src/auction/local/beta.mjs';
import {createTactical,applyTactical,advanceTactical,tacticalView,checkpointTactical,restoreTactical} from '../src/auction/tactical-online.mjs';
test('active match checkpoint rebuilds visible score, positions, ledger and queued manager actions exactly',()=>{
 const t=createTactical(['A','B'],650);applyTactical(t,0,'start',null);
 while(t.draft.turn!==null)applyTactical(t,t.draft.turn,'pick',t.draft.pool.find(p=>b.legal(t.draft,p)).id);
 for(let i=0;i<2;i++){const p=b.plan433(t.draft.clubs[i]);applyTactical(t,i,'ready11',{shape:p.shape,slots:p.slots.map(q=>q.id),cells:p.cells,jobs:p.jobs,tactics:{...b.defaultMatchTactics}})}
 let now=Date.now();for(let k=0;k<10;k++){now+=200;advanceTactical(t,true,now,.05)}
 applyTactical(t,1,'tactics11',{press:80});applyTactical(t,0,'shout11','press');
 const sub=t.match.p.subOptions('home',t.match.p.frame.players.find(p=>p.teamSide==='home').playerNumber);
 if(sub.length)applyTactical(t,0,'sub11',{out:t.match.p.frame.players.find(p=>p.teamSide==='home').playerNumber,in:sub[0].number});
 applyTactical(t,0,'rate11','60');for(let k=0;k<30;k++){now+=200;advanceTactical(t,true,now,.05)}
 applyTactical(t,1,'tactics11',{tempo:80});applyTactical(t,0,'pause11',true);
 const saved=JSON.parse(JSON.stringify(checkpointTactical(t))),restored=restoreTactical(saved);
 const a=tacticalView(t,0).match,z=tacticalView(restored,0).match;
 for(const key of ['frame','stats','ledger','controls','seq','log','lastGoal','rate','paused'])assert.deepEqual(z[key],a[key],key);
 t.match.paused=false;restored.match.paused=false;t.match.holdUntil=restored.match.holdUntil=0;
 now=Date.now();t.match.lastTick=restored.match.lastTick=now;t.match.carry=restored.match.carry=0;
 for(let k=0;k<10;k++){now+=100;advanceTactical(t,true,now,.05);advanceTactical(restored,true,now,.05)}
 assert.deepEqual(tacticalView(restored,0).match.frame,tacticalView(t,0).match.frame);
 assert.deepEqual(tacticalView(restored,0).match.stats,tacticalView(t,0).match.stats);
});


test('durable tournament survives two server restarts with the same room token, draft and live checkpoint',async()=>{
 const {createService}=await import('../server.mjs'),{createFileTournamentStore}=await import('../src/auction/tournament-store.mjs');
 const {mkdtempSync,readFileSync,rmSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const {WebSocket}=await import('ws'),{once}=await import('node:events'),{setTimeout:sleep}=await import('node:timers/promises');
 const dir=mkdtempSync(join(tmpdir(),'masaport-persist-test-'));let server,addr,clients=[];
 async function boot(){server=createService(Math.random,()=>performance.now(),.1,{tournamentStore:createFileTournamentStore(dir)});server.listen(0,'127.0.0.1');await once(server,'listening');addr='127.0.0.1:'+server.address().port;clients=[]}
 async function until(fn,ms=20000){const end=Date.now()+ms;while(Date.now()<end){const v=fn();if(v)return v;await sleep(15)}throw Error('timeout')}
 async function connect(msg){const ws=new WebSocket('ws://'+addr+'/arena-ws',{origin:'http://'+addr}),c={ws};clients.push(c);ws.on('message',raw=>{const p=JSON.parse(raw);if(p.type==='state')c.state=p;if(p.type==='session')c.session=p;if(p.type==='error')c.error=true});await once(ws,'open');ws.send(JSON.stringify(msg));await until(()=>c.state||c.error);assert.ok(c.state,'connection');return c}
 const send=(c,op,value)=>c.ws.send(JSON.stringify({type:'act',rev:c.state.rev,fixtureId:c.state.fixtureId,round:c.state.tournament.round,turn:c.state.draft?.n,op,value}));
 async function synced(group){return until(()=>group.every(c=>c.state.rev===group[0].state.rev)&&group[0].state)}
 async function bootResume(tokens){await boot();const group=[];for(const session of tokens)group.push(await connect({type:'resume',code:session.code,token:session.token}));await synced(group);return group}
 try{
  await boot();const host=await connect({type:'create',format:'tournament',kind:'league',count:4,budget:650,legs:1,seconds:60,teamName:'A'}),group=[host];
  for(let i=1;i<4;i++)group.push(await connect({type:'join',code:host.state.code,teamName:'T'+i}));
  await synced(group);send(host,'start',null);await until(()=>group.every(c=>c.state.phase==='draft'));
  for(let n=0;n<8;n++){const s=await synced(group),p=s.draft.pool.find(p=>b.legal(s.draft,p));send(group[s.draft.turn],'pick',p.id);await until(()=>group.every(c=>c.state.draft.n===n+1))}
  const saved=await synced(group),tokens=group.map(c=>c.session),ids=saved.draft.clubs.map(c=>c.squad.map(p=>p.id)),onDisk=readFileSync(join(dir,host.state.code+'.json'),'utf8');
  assert.ok(!onDisk.includes(tokens[0].token));assert.ok(onDisk.includes('tokenHash'));assert.equal(saved.persistence,'durable');
  await server.shutdown();let resumed=await bootResume(tokens);
  assert.equal(resumed[0].state.draft.n,8);assert.deepEqual(resumed[0].state.draft.clubs.map(c=>c.squad.map(p=>p.id)),ids);
  for(let n=8;n<72;n++){const s=await synced(resumed),p=s.draft.pool.find(p=>b.legal(s.draft,p));send(resumed[s.draft.turn],'pick',p.id);await until(()=>resumed.every(c=>c.state.phase!=='draft'||c.state.draft.n===n+1))}
  for(const c of resumed){await until(()=>c.state.phase==='tactics');const p=b.plan433(c.state.draft.clubs[c.state.seat]);send(c,'ready11',{shape:p.shape,slots:p.slots.map(q=>q.id),cells:p.cells,jobs:p.jobs,tactics:{...b.defaultMatchTactics}})}
  await until(()=>resumed.every(c=>c.state.phase==='match'));
  for(const c of resumed.filter(c=>c.state.seat===0))send(c,'pause11',true);
  await until(()=>resumed.every(c=>c.state.match.paused));const before=resumed.map(c=>c.state.match.frame);
  await server.shutdown();resumed=await bootResume(tokens);
  for(let i=0;i<4;i++){assert.equal(resumed[i].state.phase,'match');assert.deepEqual(resumed[i].state.match.frame,before[i]);assert.ok(resumed[i].state.match.paused)}
  assert.ok(resumed[0].state.tournament.recoveredAt);
 }finally{
  for(const c of clients)c.ws.terminate();if(server)await server.shutdown();rmSync(dir,{recursive:true,force:true});
 }
});



test('completed fixture results and next round survive a data-only checkpoint, with no active engine references',async()=>{
 const {createTournament,startTournament,tournamentPick,finishRound,checkpointTournament,restoreTournament,tournamentView}=await import('../src/auction/tournament.mjs');
 const t=createTournament({count:4,kind:'league',budget:650,seconds:60,names:['A','B','C','D']},()=>.45);
 startTournament(t,0);while(t.draft.turn!==null)tournamentPick(t,t.draft.turn,t.draft.pool.find(p=>b.legal(t.draft,p)).id);
 const savedSquads=t.draft.clubs.map(c=>c.squad.map(p=>p.id));
 for(const f of t.live){f.result={score:[2,1],winner:f.home,players:[],shootout:null,stats:{}};f.game=null;}
 finishRound(t,0);
 const record=JSON.parse(JSON.stringify(checkpointTournament(t))),z=restoreTournament(record,()=>.1);
 assert.equal(z.round,2);assert.deepEqual(z.draft.clubs.map(c=>c.squad.map(p=>p.id)),savedSquads);
 assert.deepEqual(tournamentView(z,0).tournament.standings,tournamentView(t,0).tournament.standings);
 assert.deepEqual(z.live.map(f=>[f.home,f.away]),t.live.map(f=>[f.home,f.away]));
 assert.equal(z.rounds[0].filter(f=>f.result?.score).length,2);
});
