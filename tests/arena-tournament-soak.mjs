import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createService} from '../server.mjs';
import * as b from '../src/auction/local/beta.mjs';

const N=8,server=createService(Math.random,()=>performance.now(),.01);
server.listen(0,'127.0.0.1');await once(server,'listening');const addr='127.0.0.1:'+server.address().port;
const all=[],active=[],stats={bytes:0,frames:0,draftBytes:0,draftFrames:0,matchBytes:0,matchFrames:0,fullPools:0,resumes:0,logEvents:0};
let fatal=null;
async function until(fn,ms=15000){const end=Date.now()+ms;while(Date.now()<end){if(fatal)throw fatal;const v=fn();if(v)return v;await sleep(15)}throw Error('timeout')}
async function connect(message){
 const ws=new WebSocket('ws://'+addr+'/arena-ws',{origin:'http://'+addr}),c={ws,errors:0,pool:new Map(),seq:-1,fixture:null};
 all.push(c);
 ws.on('error',e=>{fatal??=e});
 ws.on('message',raw=>{
  try{
   const s=JSON.parse(raw);if(s.type==='session'){c.session=s;return}if(s.type==='error'){c.errors++;return}if(s.type!=='state')return;
   if(s.tournamentSame){assert.ok(c.state?.tournament);s.tournament=c.state.tournament;}
   if(s.matchDelta){assert.ok(c.state?.match&&c.state.fixtureId===s.fixtureId);s.match={...c.state.match,...s.match};}
   stats.bytes+=raw.length;stats.frames++;
   if(s.phase==='draft'){
    stats.draftBytes+=raw.length;stats.draftFrames++;
    if(s.draft.pool){stats.fullPools++;c.pool=new Map(s.draft.pool.map(p=>[p.id,p]));}
    else{const cards=new Map([...c.pool,...(c.state?.draft?.clubs||[]).flatMap(q=>q.squad||[]).map(p=>[p.id,p])]);s.draft.pool=s.draft.poolIds.map(id=>cards.get(id));s.draft.clubs=s.draft.clubs.map(q=>q.squadIds?{...q,squad:q.squadIds.map(id=>cards.get(id))}:q);assert.ok(s.draft.pool.concat(s.draft.clubs.flatMap(q=>q.squad)).every(Boolean),'draft delta missed');c.pool=new Map(s.draft.pool.map(p=>[p.id,p]));}
    assert.equal(s.draft.pool.length,364-s.draft.n);
   }
   if(s.match){
    stats.matchBytes+=raw.length;stats.matchFrames++;
    if(c.fixture!==s.fixtureId){c.fixture=s.fixtureId;c.seq=-1}
    for(const e of s.match.log){if(c.seq>=0)assert.equal(e.seq,c.seq+1,'match delta gap');c.seq=e.seq;stats.logEvents++}
    if(s.match.log.length)assert.equal(c.seq,s.match.seq);
    assert.ok(s.match.frame.players.length<=22);
    assert.ok(Number.isFinite(s.match.frame.ball.x)&&Number.isFinite(s.match.frame.ball.y));
    assert.equal(Object.keys(s.match.controls[s.seat?'home':'away'].options).length,0);
   }
   c.state=s;
  }catch(e){fatal=e;}
 });
 await once(ws,'open');ws.send(JSON.stringify({...message,compact:true}));await until(()=>c.state);return c;
}
function call(c,op,value){
 const s=c.state;c.ws.send(JSON.stringify({type:'act',op,value,rev:s.rev,turn:s.draft?.n,fixtureId:s.fixtureId,round:s.tournament?.round}));
}
async function sync(){return until(()=>active.every(c=>c.state?.rev===active[0].state.rev)&&active[0].state)}
async function resume(seat){
 const old=active[seat],session=old.session;old.ws.close();await until(()=>active[(seat+1)%N].state.allConnected[seat]===false);
 const c=await connect({type:'resume',code:session.code,token:session.token});assert.equal(c.state.managerSeat,seat);active[seat]=c;stats.resumes++;await sync();return c;
}
try{
 const a=await connect({type:'create',format:'tournament',count:N,kind:'league',legs:1,seconds:60,budget:650,name:'Sekizli test',teamName:'Takım 1'});
 active.push(a);
 for(let i=1;i<N;i++)active.push(await connect({type:'join',code:a.state.code,teamName:'Takım '+(i+1)}));
 await sync();call(a,'start',null);
 await until(()=>active.every(c=>c.state.phase==='draft'));
 for(let n=0;n<N*18;n++){
  if(n===12){const r=await resume(3);assert.equal(r.state.draft.n,n);}
  const s=await sync(),d=s.draft;assert.equal(d.n,n);
  const p=d.pool.find(p=>b.legal(d,p));assert.ok(p,'legal draft option');
  call(active[d.turn],'pick',p.id);await until(()=>active.every(c=>c.state.phase!=='draft'||c.state.draft.n===n+1));
 }
 const start=await sync();assert.equal(start.tournament.round,1);
 assert.equal(start.tournament.clubs.reduce((v,c)=>v+c.count,0),144);
 console.log(JSON.stringify({stage:'draft',bytes:stats.draftBytes,frames:stats.draftFrames,fullPools:stats.fullPools,resumes:stats.resumes}));
 let fixtures=0;
 const weeks=Number(process.env.MP_SOAK_WEEKS||7);assert.ok(Number.isInteger(weeks)&&weeks>=1&&weeks<=7);
 for(let week=1;week<=weeks;week++){
  await until(()=>active.every(c=>c.state.phase==='tactics'&&c.state.tournament.round===week));
  // Ready all managers in the current round independently.
  for(const c of active){
   const s=c.state,club=s.draft.clubs[s.seat],plan=s.savedPlan||b.plan433(club),tactics={...(s.savedTactics||b.defaultMatchTactics),counter:plan.counter};
   if(week===1&&s.managerSeat===0)tactics.press=80;
   call(c,'ready11',{shape:plan.shape,slots:plan.slots.map(p=>p.id),cells:plan.cells,jobs:plan.jobs,tactics});
  }
  await until(()=>active.every(c=>c.state.phase==='match'));assert.equal(new Set(active.map(c=>c.state.fixtureId)).size,4);
  if(week===1){
   await until(()=>active[0].state.match.frame.time>0);
   const guest=active.find(c=>c.state.seat===1),seat=guest.state.managerSeat;
   const home=active.find(c=>c.state.fixtureId===guest.state.fixtureId&&c.state.seat===0);
   call(home,'pause11',true);await until(()=>home.state.match.paused&&guest.state.match.paused);
   const before=guest.state.match.frame.time,r=await resume(seat);
   assert.equal(r.state.match.frame.time,before,'reconnect changed paused frame');
   call(home,'pause11',false);await until(()=>!home.state.match.paused);
  }
  for(const c of active.filter(c=>c.state.seat===0))call(c,'rate11','60');
  await until(()=>active.every(c=>c.state.phase==='competition'&&c.state.tournament.roundDone),150000);
  const state=await sync(),c=state.tournament,round=c.rounds[week-1];fixtures+=round.length;
  assert.equal(round.length,4);assert.ok(round.every(f=>f.done&&f.score.every(Number.isInteger)));
  const table=c.standings[0].rows;assert.ok(table.every(r=>r.played===week));assert.equal(table.reduce((v,r)=>v+r.gf,0),table.reduce((v,r)=>v+r.ga,0));
  assert.ok(active.every(x=>JSON.stringify(x.state.tournament.standings)===JSON.stringify(c.standings)));
  assert.equal(active.reduce((v,c)=>v+c.errors,0),0);
  console.log(JSON.stringify({stage:'week',week,fixtures,leaders:table.slice(0,2).map(x=>[x.seat,x.points]),matchFrames:stats.matchFrames,matchMB:Math.round(stats.matchBytes/1e5)/10,heapMB:Math.round(process.memoryUsage().heapUsed/1e6)}));
  call(active[0],'nextRound',null);
 }
 if(weeks<7){await until(()=>active.every(c=>c.state.tournament.round===weeks+1));console.log(JSON.stringify({stage:'partial',fixtures,...stats}));}else{
 await until(()=>active.every(c=>c.state.tournament.champion!==null));
 const final=await sync();assert.equal(fixtures,28);assert.equal(final.tournament.champion,final.tournament.standings[0].rows[0].seat);
 assert.equal(final.tournament.rounds.flat().length,28);assert.equal(new Set(final.tournament.rounds.flat().map(f=>[f.home,f.away].sort((a,z)=>a-z).join(':'))).size,28);
 console.log(JSON.stringify({stage:'done',champion:final.tournament.champion,fixtures,...stats,avgDraft:Math.round(stats.draftBytes/stats.draftFrames),avgMatch:Math.round(stats.matchBytes/stats.matchFrames)}));}
}finally{for(const c of all)c.ws.terminate();await server.shutdown()}
