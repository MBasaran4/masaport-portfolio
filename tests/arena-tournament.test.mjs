
import test from 'node:test';
import assert from 'node:assert/strict';
import * as b from '../src/auction/local/beta.mjs';
import {leagueRounds,cupRound,competitionStandings,createTournament,tournamentPick,startTournament,finishRound} from '../src/auction/tournament.mjs';
test('4/6/8 manager snake drafts remain feasible at the safe minimum and enforce unique players',()=>{
 for(const n of [4,6,8]){
  const min=b.tournamentMinimumBudget(n);
  assert.throws(()=>b.tournamentDraft(Array.from({length:n},(_,i)=>({name:'T'+i})),min-1));
  for(const budget of [min,650,1200]){
   const d=b.tournamentDraft(Array.from({length:n},(_,i)=>({name:'T'+i})),budget);
   for(let i=0;i<n*18;i++){
    assert.equal(d.turn,Math.floor(i/n)%2?n-1-i%n:i%n);
    const legal=d.pool.filter(p=>b.legal(d,p));assert.ok(legal.length,'draft locked '+n+'/'+budget+'/'+i);
    const chosen=legal.sort((a,b)=>i%2?b.cost-a.cost:a.cost-b.cost)[Math.min(2,legal.length-1)];
    assert.ok(b.pick(d,chosen.id));
   }
   assert.equal(d.turn,null);
   assert.equal(new Set(d.clubs.flatMap(c=>c.squad.map(p=>p.id))).size,n*18);
   for(const c of d.clubs){assert.equal(c.squad.length,18);assert.ok(c.cash>=0);assert.equal(c.cash+c.squad.reduce((s,p)=>s+p.cost,0),budget);assert.ok(c.squad.some(p=>p.pos==='KL'))}
  }
 }
});
test('league fixture pairs are unique, every team plays each week, home/away legs reverse',()=>{
 for(const n of [4,6,8]){
  const ids=Array.from({length:n},(_,i)=>i),r=leagueRounds(ids,2);
  assert.equal(r.length,2*(n-1));
  const pairs=new Set();
  for(const round of r){assert.equal(round.length,n/2);assert.equal(new Set(round.flat()).size,n);for(const [a,b] of round)pairs.add(a+'-'+b)}
  const single=r.slice(0,n-1).flat();const homes=ids.map(id=>single.filter(p=>p[0]===id).length);assert.ok(Math.max(...homes)-Math.min(...homes)<=1,'home and away balance');assert.equal(pairs.size,n*(n-1));assert.deepEqual(r[n-1],r[0].map(([a,b])=>[b,a]));
 }
});
test('cup draw with six participants has two byes; league standings follow points, goal difference and goals',()=>{
 const c=cupRound([0,1,2,3,4,5]);assert.equal(c.length,4);assert.equal(c.filter(p=>p[1]===null).length,2);
 assert.equal(new Set(c.flat().filter(x=>x!==null)).size,6);
 const s=competitionStandings([0,1,2,3],[{home:0,away:1,score:[2,0]},{home:2,away:3,score:[0,1]},{home:0,away:3,score:[1,1]}]);
 assert.deepEqual(s.map(x=>[x.seat,x.points,x.gd]),[[0,4,2],[3,4,1],[2,0,-1],[1,0,-2]]);
});
test('tournament advances only after the whole round and preserves original squads',()=>{
 const t=createTournament({count:4,kind:'cup',budget:650,legs:1,seconds:30,names:['A','B','C','D']},()=>.51);
 startTournament(t,0);
 while(t.draft.turn!==null)tournamentPick(t,t.draft.turn,t.draft.pool.find(p=>b.legal(t.draft,p)).id);
 assert.equal(t.phase,'round');assert.equal(t.live.length,2);
 const original=t.draft.clubs.map(c=>c.squad.map(p=>p.id));
 assert.throws(()=>finishRound(t,0));
 for(const [i,f] of t.live.entries()){f.result={score:[i+1,0],winner:f.home,shootout:null,stats:[],players:[]}}
 finishRound(t,0);assert.equal(t.live.length,1);
 assert.deepEqual(t.draft.clubs.map(c=>c.squad.map(p=>p.id)),original);
 const f=t.live[0];f.result={score:[1,0],winner:f.home,shootout:null,stats:[],players:[]};finishRound(t,0);
 assert.equal(t.phase,'done');assert.equal(t.champion,f.home);
});


test('group format has three group matchweeks followed by crossed semifinals and a final',()=>{
 const t=createTournament({count:8,kind:'groups',budget:650,seconds:30,names:Array.from({length:8},(_,i)=>'T'+i)},()=>.31);
 startTournament(t,0);
 while(t.draft.turn!==null)tournamentPick(t,t.draft.turn,t.draft.pool.find(p=>b.legal(t.draft,p)).id);
 for(let week=1;week<=3;week++){
  assert.equal(t.live.length,4);assert.equal(new Set(t.live.flatMap(f=>[f.home,f.away])).size,8);
  for(const f of t.live)f.result={score:[2,1],winner:f.home,players:[],shootout:null};
  finishRound(t,0);
 }
 assert.equal(t.round,4);assert.equal(t.live.length,2);
 for(const f of t.live){assert.notEqual(t.groups.findIndex(g=>g.includes(f.home)),t.groups.findIndex(g=>g.includes(f.away)));f.result={score:[1,0],winner:f.home,players:[],shootout:null}}
 finishRound(t,0);assert.equal(t.live.length,1);
});
test('cup round simulator yields real scores, penalty winner if drawn, and a champion',async()=>{
 const {applyTournament,advanceTournament,tournamentView}=await import('../src/auction/tournament.mjs');
 const t=createTournament({count:4,kind:'cup',budget:450,seconds:30,names:['A','B','C','D']},()=>.63);
 const connected=[true,true,true,true],away=[0,0,0,0];
 startTournament(t,0);
 while(t.draft.turn!==null)tournamentPick(t,t.draft.turn,t.draft.pool.find(p=>b.legal(t.draft,p)).id);
 for(let round=0;round<2;round++){
  for(const fixture of t.live)for(const seat of [fixture.home,fixture.away]){
   const p=b.plan433(t.draft.clubs[seat]);applyTournament(t,seat,'ready11',{shape:p.shape,slots:p.slots.map(x=>x.id),cells:p.cells,jobs:p.jobs,tactics:{...b.defaultMatchTactics}},connected);
  }
  for(const f of t.live)applyTournament(t,f.home,'rate11','60',connected);
  let now=Date.now(),i=0;
  while(!t.live.every(f=>f.result)){now+=200;advanceTournament(t,connected,away,now,.01);assert.ok(++i<4000)}
  for(const f of t.live){
   assert.ok(f.result.winner===f.home||f.result.winner===f.away);
   assert.equal(!!f.result.shootout,f.result.score[0]===f.result.score[1]);
   if(f.result.shootout)assert.notEqual(...f.result.shootout.score);
   assert.equal(f.game,null,'Completed engine released');
  }
  finishRound(t,0);
 }
 assert.equal(t.phase,'done');assert.ok(t.order.includes(t.champion));assert.equal(tournamentView(t,0).tournament.champion,t.champion);
});
test('draft timer uses an authorized legal automatic pick and waits for the next turn',async()=>{
 const {advanceTournament}=await import('../src/auction/tournament.mjs');
 const t=createTournament({count:4,kind:'league',budget:b.tournamentMinimumBudget(4),seconds:30,names:['A','B','C','D']},()=>.33);
 startTournament(t,0,1000);assert.equal(t.draft.n,0);
 advanceTournament(t,[true,false,true,true],[0,1000,0,0],30999);assert.equal(t.draft.n,0);
 advanceTournament(t,[true,false,true,true],[0,1000,0,0],31000);assert.equal(t.draft.n,1);assert.equal(t.auto[0].seat,0);assert.equal(t.draft.turn,1);
});



test('knockout penalties use the actual active players and always resolve a winner',async()=>{
 const {penaltyShootout}=await import('../src/auction/tournament.mjs');
 const d=b.marketDraft([{name:'A'},{name:'B'}],650);
 while(d.turn!==null)b.pick(d,d.pool.find(p=>b.legal(d,p)).id);
 const plans=d.clubs.map(b.plan433),players=plans.flatMap((p,i)=>p.slots.slice(0,11).map(q=>({teamSide:i?'away':'home',playerNumber:p.numbers[q.id]})));
 const f={id:9,home:2,away:3,game:{plans,draft:{clubs:d.clubs},match:{game:{seed:135},p:{frame:{players}}}}};
 const result=penaltyShootout(f,null);
 assert.deepEqual(result,penaltyShootout(f,null));assert.ok(result.winner===2||result.winner===3);assert.notEqual(result.score[0],result.score[1]);
 for(const [i,kicks] of result.kicks.entries()){assert.ok(kicks.length>=3);assert.equal(kicks.filter(k=>k.goal).length,result.score[i]);assert.ok(kicks.every(k=>plans[i].slots.slice(0,11).some(p=>p.name===k.name)))}
});



test('compact tournament snapshots transmit only remaining ids after initial pool; reconnect sends a full pool',async()=>{
 const {createService}=await import('../server.mjs'),{WebSocket}=await import('ws'),{once}=await import('node:events');
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)),server=createService(Math.random,()=>performance.now(),1);
 server.listen(0,'127.0.0.1');await once(server,'listening');const addr='127.0.0.1:'+server.address().port,clients=[];
 async function wait(fn){for(let i=0;i<300;i++){const v=fn();if(v)return v;await sleep(10)}throw Error('timeout')}
 async function connect(message){
  const ws=new WebSocket('ws://'+addr+'/arena-ws',{origin:'http://'+addr}),c={ws};clients.push(c);
  ws.on('message',raw=>{const p=JSON.parse(raw);if(p.type==='state'){c.state=p;c.bytes=raw.length}if(p.type==='session')c.session=p});
  await once(ws,'open');ws.send(JSON.stringify({...message,compact:true}));await wait(()=>c.state);return c;
 }
 try{
  const a=await connect({type:'create',format:'tournament',kind:'league',count:4,legs:1,seconds:60,budget:650,teamName:'A'});
  const others=[];for(let i=0;i<3;i++)others.push(await connect({type:'join',code:a.state.code,teamName:'T'+i}));
  await wait(()=>a.state.connected.every(Boolean));a.ws.send(JSON.stringify({type:'act',op:'start',value:null,rev:a.state.rev}));
  await wait(()=>a.state.phase==='draft');assert.equal(a.state.draft.pool.length,364);const firstBytes=a.bytes;
  const full=a.state.draft,chosen=full.pool.find(p=>b.legal(full,p));assert.ok(chosen);
  a.ws.send(JSON.stringify({type:'act',op:'pick',value:chosen.id,rev:a.state.rev,turn:0}));
  await wait(()=>a.state.draft?.n===1);
  assert.equal(a.state.draft.pool,undefined);assert.equal(a.state.draft.poolIds.length,363);
  assert.ok(!a.state.draft.poolIds.includes(chosen.id));assert.ok(a.bytes<firstBytes*.45);
  const token=others[0].session;others[0].ws.close();await wait(()=>!a.state.connected[1]);
  const re=await connect({type:'resume',code:token.code,token:token.token});
  assert.equal(re.state.draft.pool.length,363);assert.equal(re.state.draft.n,1);assert.equal(re.state.managerSeat,1);
 }finally{for(const c of clients)c.ws.terminate();await server.shutdown()}
});



test('compact match movement retains accurate score, sends stats on cadence, and restores full view on reconnect or new fixture',async()=>{
 const {compactArenaState}=await import('../src/auction/online-wire.mjs');
 const wire={},controls={home:{options:{1:[{number:12}]}},away:{options:{2:[{number:13}]}}};
 const s={format:'tactical',phase:'match',seat:0,fixtureId:14,teams:[{name:'A',squad:[1]},{name:'B',squad:[2]}],tournament:{name:'T',round:1},match:{seq:1,frame:{time:.25,period:'first_half',score:{home:0,away:0}},rules:{players:11},controls,stats:{home:{pass:1}},ledger:{changes:[]},lastGoal:null,paused:false,log:[{seq:1,type:'pass'}]}};
 const first=compactArenaState(s,wire);assert.ok(first.match.ledger&&first.match.rules&&first.tournament);assert.equal(first.match.controls.away.options[2],undefined);assert.ok(s.match.controls.away.options[2]);assert.equal(first.teams[0].squad,undefined);
 const second=compactArenaState({...s,match:{...s.match,seq:2,frame:{...s.match.frame,time:.5},log:[...s.match.log,{seq:2,type:'pass'}]}},wire);
 assert.equal(second.matchDelta,true);assert.equal(second.tournamentSame,true);assert.equal(second.match.ledger,undefined);assert.equal(second.match.rules,undefined);assert.deepEqual(second.match.log.map(x=>x.seq),[2]);
 const goal=compactArenaState({...s,match:{...s.match,seq:3,frame:{...s.match.frame,score:{home:1,away:0}},log:[{seq:3,type:'goal'}]}},wire);
 assert.ok(goal.match.ledger&&goal.match.stats);assert.equal(goal.match.frame.score.home,1);assert.deepEqual(goal.match.log.map(x=>x.seq),[3]);
 const resumed=compactArenaState(s,{});assert.ok(resumed.match.rules&&resumed.match.ledger&&resumed.tournament);
 const next=compactArenaState({...s,fixtureId:15},wire);assert.ok(next.match.rules&&next.match.ledger);assert.equal(next.matchDelta,undefined);
});



test('tournament lobby releases abandoned guest seats but an active tournament tolerates a reconnect',async()=>{
 const {tournamentRoomExpiry}=await import('../src/auction/tournament.mjs');
 const now=200000,grace=180000,online={ws:{},away:0},old={ws:null,away:10},recent={ws:null,away:now-5000};
 assert.deepEqual(tournamentRoomExpiry([online,old,recent,null],'waiting',now,grace),{discard:false,release:[1]});
 assert.deepEqual(tournamentRoomExpiry([old,online,recent,null],'waiting',now,grace),{discard:true,release:[]});
 assert.deepEqual(tournamentRoomExpiry([online,old,recent,old],'round',now,grace),{discard:false,release:[]});
 assert.deepEqual(tournamentRoomExpiry([old,old,old,old],'draft',now,grace),{discard:true,release:[]});
});
