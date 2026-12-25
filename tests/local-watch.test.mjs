import test from 'node:test';
import assert from 'node:assert/strict';
import * as beta from '../src/auction/local/beta.mjs';
const r={length:105,boxDepth:16.5};
const frame=(time,x,events=[],side='home',phase='open_play',shot=null)=>({time,phase,ball:{x,y:34},activeShot:shot,possession:{teamSide:side},events});

test('adaptive playback slows four simulated seconds before actual critical events',()=>{
 assert.equal(typeof beta.watchPlayback,'function');
 for(const type of ['foul','corner','goal','shot','save','penalty']){
  const frames=Array.from({length:61},(_,i)=>({...frame(i*.25,52,i===24?[{type,teamSide:'home',chanceQuality:.5}]:[]),period:i===60?'ended':'first_half',score:{home:i>=24&&type==='goal'?1:0,away:0}}));
  let index=0;const game={get frame(){return frames[index]},step(){return frames[++index]}};
  const playback=beta.watchPlayback(game,r);
  assert.equal(playback.rate('auto'),60);
  for(let i=1;i<=7;i++){assert.equal(playback.step(),frames[i]);assert.equal(playback.rate('auto'),60);}
  assert.equal(playback.step(),frames[8]);assert.equal(playback.rate('auto'),1.25);
  assert.equal(playback.frame.score.home,0);
  assert.equal(playback.rate('30'),30);
  for(let i=9;i<=35;i++){assert.equal(playback.step(),frames[i]);assert.equal(playback.rate('auto'),1.25);}
  assert.equal(playback.step(),frames[36]);assert.equal(playback.rate('auto'),60);
  for(let i=37;i<=60;i++)assert.equal(playback.step(),frames[i]);
  assert.equal(index,60);assert.equal(playback.step(),frames[60]);
 }
});
test('low-quality long-range attempts do not slow every routine possession',()=>{
 const frames=Array.from({length:25},(_,i)=>({...frame(i*.25,52,i===12?[{type:'shot',teamSide:'home',chanceQuality:.05,position:{x:52,y:34}}]:[]),period:i===24?'ended':'first_half'}));
 let index=0;const p=beta.watchPlayback({get frame(){return frames[index]},step(){return frames[++index]}},r);
 for(let i=0;i<24;i++){assert.equal(p.rate('auto'),60);p.step();}
});
test('match statistics count actual side-specific events and open-play possession only',()=>{
 assert.equal(typeof beta.createWatchStats,'function');
 const s=beta.createWatchStats();
 let prev=frame(0,52);
 const event=(type,teamSide)=>({type,teamSide});
 for(const next of [
  frame(.25,52,[event('pass','home'),event('shot','home')]),
  frame(.5,52,[event('save','away'),event('foul','away')],'away'),
  frame(.75,52,[event('corner','home')],'away','corner'),
  frame(1,52,[event('interception','away'),event('tackle','home'),event('pass',undefined)],'away')
 ]){s.record(prev,next);prev=next;}
 const v=s.view();
 assert.equal(v.home.shot,1);assert.equal(v.away.save,1);assert.equal(v.away.foul,1);
 assert.equal(v.home.pass,1);assert.equal(v.away.pass,0);assert.equal(v.home.corner,1);
 assert.equal(v.home.tackle,1);assert.equal(v.away.interception,1);
 assert.equal(v.home.possession,33);assert.equal(v.away.possession,67);
});
// Confirmed receiver + passer events, not merely an attempted pass.
function goalFrame(time,events,ownerId=null){
 return {time,ball:{ownerId},players:[{id:'home-a',playerName:'Asistçi'},{id:'home-b',playerName:'Golcü'},{id:'away-a',playerName:'Rakip'}],events};
}
const ge=(type,playerId='home-b',extra={})=>({type,playerId,teamSide:playerId.startsWith('home-')?'home':'away',...extra});
test('goal announcement credits the confirmed passer at the matching shot',()=>{
 assert.equal(typeof beta.createGoalTracker,'function');
 const g=beta.createGoalTracker();
 assert.deepEqual(g.record(goalFrame(10,[ge('receive','home-b',{secondaryPlayerId:'home-a'})],'home-b')),[]);
 assert.deepEqual(g.record(goalFrame(12,[ge('shot')]),null),[]);
 const [goal]=g.record(goalFrame(13,[ge('goal','home-b',{score:{home:1,away:0}}),ge('kickoff','away-a')],'away-a'));
 assert.equal(goal.scorer,'Golcü');assert.equal(goal.assist,'Asistçi');assert.equal(goal.teamSide,'home');assert.deepEqual(goal.score,{home:1,away:0});
});
test('no fabricated assist on missed pass, opposition recovery, rebound or penalty',()=>{
 for(const mode of ['attempt','recovery','rebound','penalty','long_solo']){
  const g=beta.createGoalTracker();
  if(mode==='attempt')g.record(goalFrame(1,[ge('pass','home-a',{secondaryPlayerId:'home-b'})]));
  else g.record(goalFrame(1,[ge('receive','home-b',{secondaryPlayerId:'home-a'})],'home-b'));
  if(mode==='recovery')g.record(goalFrame(2,[ge('interception','away-a')],'away-a'));
  if(mode==='rebound'){g.record(goalFrame(3,[ge('shot')]));g.record(goalFrame(4,[ge('save','away-a')]));}
  g.record(goalFrame(mode==='long_solo'?18:5,[ge(mode==='penalty'?'penalty':'shot')]));
  const [goal]=g.record(goalFrame(20,[ge('goal','home-b',{outcome:mode==='penalty'?'penalty_goal':'open_play_goal',score:{home:1,away:0}})]));
  assert.equal(goal.assist,null,mode);
 }
});

function fullDraft(seed=1){
 const g=beta.draft([{name:'A'},{name:'B'}]);
 for(let i=0;i<36;i++){const a=g.pool.filter(p=>beta.legal(g,p));assert.ok(beta.pick(g,a[(seed*7+i*11)%a.length].id))}
 return g.clubs;
}
test('match ledger keeps both elevens, bench and real substitution history',()=>{
 assert.equal(typeof beta.createMatchLedger,'function');
 const clubs=fullDraft(),plans=clubs.map(beta.plan433),game=beta.play(clubs,[{},{}],plans);
 const start=game.frame,ledger=beta.createMatchLedger(plans,start);
 const a=start.players.find(p=>p.teamSide==='home'&&p.roleName==='ST');
 const mate=start.players.find(p=>p.teamSide==='home'&&p.id!==a.id);
 const bench=plans[0].slots[11],number=plans[0].numbers[bench.id];
 const incoming={...a,id:'home-bench-0-'+number,playerNumber:number,playerName:bench.name};
 let v=ledger.view();assert.equal(v.home.starters.length,11);assert.equal(v.home.bench.length,7);assert.equal(v.away.starters.length,11);assert.equal(v.away.bench.length,7);assert.equal(v.home.bench[0].rating,null);
 const f={...start,time:60,events:[{type:'goal',playerId:a.id,teamSide:'home'}]};
 ledger.record(start,f,[{scorerId:a.id,assistId:mate.id}]);
 v=ledger.view();assert.equal(v.home.starters.find(p=>p.number===a.playerNumber).goals,1);assert.equal(v.home.starters.find(p=>p.number===mate.playerNumber).assists,1);
 assert.ok(v.home.starters.find(p=>p.number===a.playerNumber).rating>6.3);
 const sub={...f,time:75,players:f.players.map(p=>p.id===a.id?incoming:p),events:[{type:'substitution',teamSide:'home',playerId:incoming.id,secondaryPlayerId:a.id,time:75}]};
 ledger.record(f,sub,[]);v=ledger.view();
 assert.equal(v.home.starters.find(p=>p.number===a.playerNumber).left,75);
 assert.equal(v.home.bench[0].entered,75);assert.equal(v.home.bench[0].rating,null);
 assert.equal(v.changes[0].incoming,bench.name);assert.equal(v.changes[0].outgoing,a.playerName);
 ledger.record(sub,{...sub,time:75.25,events:[]},[]);
 assert.ok(ledger.view().home.bench[0].rating!==null);
});
test('real full match integrates actual draft reserves, without introducing a keeper into outfield',()=>{
 const clubs=fullDraft(1),plans=clubs.map(beta.plan433),game=beta.play(clubs,[{},{}],plans);
 assert.equal(game.frame.players.length,22);
 let count=0;const limits={home:0,away:0};
 while(game.frame.period!=='ended'){
  const f=game.step();
  for(const e of f.events.filter(e=>e.type==='substitution')){
   const i=e.teamSide==='home'?0:1,bench=plans[i].slots.slice(11);
   const p=f.players.find(p=>p.id===e.playerId);assert.ok(p);
   assert.ok(bench.some(b=>plans[i].numbers[b.id]===p.playerNumber));
   const expected=p.roleName==='GK'?'KL':['LB','LCB','CB','RCB','RB','LWB','RWB'].includes(p.roleName)?'SV':['LW','RW','LF','CF','RF','ST'].includes(p.roleName)?'FV':'OS';
   assert.equal(bench.find(b=>plans[i].numbers[b.id]===p.playerNumber).pos,expected);
   assert.ok(++limits[e.teamSide]<=5);count++;
  }
 }
 assert.ok(count>0,'Expected actual substitutions in the match');
});

test('touchline shout waits for the visible buffer, affects only its team and expires',()=>{
 const clubs=fullDraft(2),plans=clubs.map(beta.plan433),game=beta.play(clubs,[{press:55,tempo:55},{press:55,tempo:55}],plans);
 const baseline=beta.play(clubs,[{press:55,tempo:55},{press:55,tempo:55}],clubs.map(beta.plan433));
 const p=beta.watchPlayback(game,game.rules);
 assert.equal(typeof p.shout,'function');
 assert.equal(p.rate('auto'),60);
 assert.ok(p.shout('home','press'));
 assert.equal(p.coachStatus('home').pending,'press');
 assert.equal(p.shout('home','calm'),false);
 assert.equal(p.shout('away','invalid'),false);
 for(let i=0;i<16;i++){
  const shown=p.step(),expected=baseline.step();
  assert.equal(shown.time,expected.time);
  assert.deepEqual(shown.players,expected.players);
  assert.ok(!shown.events.some(e=>e.type==='manager_shout'));
 }
 const applied=p.step(),expected=baseline.step();
 assert.ok(applied.events.some(e=>e.type==='manager_shout'&&e.teamSide==='home'&&e.outcome==='press'));
 assert.equal(p.coachStatus('home').pending,null);
 assert.equal(p.coachStatus('home').active,'press');
 assert.equal(p.coachStatus('away').active,null);
 assert.ok(game.press()>baseline.press());
 assert.equal(p.shout('home','calm'),false);
 let different=0,ended=false;
 while(p.frame.time<applied.time+95){
  const f=p.step(),b=baseline.step();
  if(f.players.some((v,i)=>Math.abs(v.x-b.players[i].x)+Math.abs(v.y-b.players[i].y)>.1))different++;
  if(f.events.some(e=>e.type==='manager_end'&&e.teamSide==='home'))ended=true;
 }
 assert.ok(different>0);assert.ok(ended);assert.equal(p.coachStatus('home').active,null);
 assert.equal(p.shout('home','calm'),false);
 while(p.frame.time<applied.time+181)p.step();
 assert.ok(p.shout('home','calm'));
});

test('manual substitution drains look-ahead and changes selected players at the same stoppage',()=>{
 const clubs=fullDraft(1),plans=clubs.map(beta.plan433),make=()=>beta.play(clubs,[{},{}],clubs.map(beta.plan433));
 const game=make(),baseline=make(),p=beta.watchPlayback(game,game.rules);
 assert.equal(typeof p.substitute,'function');
 p.rate('auto');
 const out1=plans[0].numbers[plans[0].slots[0].id],out2=plans[0].numbers[plans[0].slots[1].id];
 const spare1=plans[0].slots.slice(11).find(q=>q.pos==='KL'),spare2=plans[0].slots.slice(11).find(q=>q.pos==='SV');
 const in1=plans[0].numbers[spare1.id],in2=plans[0].numbers[spare2.id];
 assert.equal(p.substitute('home',out1,in2),false);
 assert.ok(p.substitute('home',out1,in1));assert.ok(p.substitute('home',out2,in2));
 assert.equal(p.substitute('home',out1,in1),false);
 assert.equal(p.subStatus('home').pending.length,2);
 for(let i=0;i<16;i++){const f=p.step(),z=baseline.step();assert.deepEqual(f.players,z.players);assert.ok(!f.events.some(e=>e.type==='substitution'))}
 let result;
 for(let i=0;i<8000;i++){
  const f=p.step(),events=f.events.filter(e=>e.type==='substitution'&&e.outcome==='manual_manager_request');
  if(events.length){result={f,events};break}
 }
 assert.ok(result);assert.equal(result.events.length,2);assert.notEqual(result.f.phase,'open_play');
 const numbers=result.f.players.filter(q=>q.teamSide==='home').map(q=>q.playerNumber);
 assert.ok(numbers.includes(in1)&&numbers.includes(in2)&&!numbers.includes(out1)&&!numbers.includes(out2));
 assert.equal(p.subStatus('home').remaining,3);assert.equal(p.subStatus('home').windows,2);
 assert.equal(p.subStatus('home').pending.length,0);assert.equal(p.substitute('home',out1,in1),false);
});


test('goal is a substitution opportunity before the ensuing open play, even with adaptive look-ahead',()=>{
 const clubs=fullDraft(1),plans=clubs.map(beta.plan433),make=()=>beta.play(clubs,[{},{}],clubs.map(beta.plan433));
 const baseline=make();
 let before=baseline.frame,goal;
 for(let i=0;i<8000;i++){const f=baseline.step();if(f.events.some(e=>e.type==='goal')&&before.phase==='open_play'){goal=f;break}before=f}
 assert.ok(goal,'fixture has an open-play goal');
 const side='home',out=plans[0].numbers[plans[0].slots[0].id],incoming=plans[0].numbers[plans[0].slots.slice(11).find(p=>p.pos==='KL').id];
 // Request just before the goal; it must execute at the following kickoff.
 const game=make();
 while(game.frame.time<before.time)game.step();
 assert.ok(game.requestSub(side,out,incoming));
 const scored=game.step();assert.ok(scored.events.some(e=>e.type==='goal'));
 const sub=game.step();assert.equal(sub.phase,'kickoff');
 assert.ok(sub.events.some(e=>e.type==='substitution'&&e.outcome==='manual_manager_request'));
 assert.ok(sub.players.some(p=>p.teamSide===side&&p.playerNumber===incoming));
 assert.equal(sub.subControl.home.remaining,4);assert.equal(sub.subControl.home.windows,2);
 // A viewer can also request a sub while the already-visible goal is being celebrated.
 const view=make(),play=beta.watchPlayback(view,view.rules);
 while(play.frame.time<goal.time){play.rate('auto');play.step()}
 assert.ok(play.frame.events.some(e=>e.type==='goal'));
 assert.ok(play.substitute(side,out,incoming));
 play.rate('auto');
 const changed=play.step();assert.equal(changed.phase,'kickoff');
 assert.ok(changed.events.some(e=>e.type==='substitution'&&e.outcome==='manual_manager_request'));
 assert.equal(play.subStatus(side).pending.length,0);assert.equal(play.subStatus(side).windows,2);
 assert.equal(play.step().phase,'open_play');
});

test('match tactics apply at the visible boundary, independently per side, and persist after a shout',()=>{
 const clubs=fullDraft(1),make=()=>beta.play(clubs,[{press:55,tempo:55,width:55},{press:55,tempo:55,width:55}],clubs.map(beta.plan433));
 const game=make(),baseline=make(),p=beta.watchPlayback(game,game.rules);
 assert.equal(typeof p.changeTactics,'function');
 p.rate('auto');
 assert.equal(p.changeTactics('home',{formation:'4-4-2'}),false);
 assert.equal(p.changeTactics('home',{press:120}),false);
 assert.ok(p.changeTactics('home',{press:80,width:80,counter:true}));
 assert.ok(p.changeTactics('away',{style:'direct',tempo:80}));
 assert.ok(p.shout('home','press'));
 assert.equal(p.tacticStatus('home').current.press,55);
 assert.equal(p.tacticStatus('home').pending.press,80);
 for(let i=0;i<16;i++){const f=p.step(),b=baseline.step();assert.deepEqual(f.players,b.players);assert.ok(!f.events.some(e=>e.type==='manager_tactics'))}
 const f=p.step();baseline.step();
 assert.equal(f.events.filter(e=>e.type==='manager_tactics').length,2);
 assert.equal(p.tacticStatus('home').current.press,80);
 assert.equal(p.tacticStatus('home').current.counter,true);
 assert.equal(p.tacticStatus('away').current.style,'direct');
 assert.equal(p.tacticStatus('home').pending,null);
 assert.ok(game.press()>80);
 // Change the permanent value while the shout is still active.
 assert.ok(p.changeTactics('home',{press:30}));
 p.step();assert.equal(p.tacticStatus('home').current.press,30);
 assert.ok(game.press()>30);
 while(p.frame.time<f.time+92)p.step();
 assert.equal(p.coachStatus('home').active,null);
 assert.equal(p.tacticStatus('home').current.press,30);
 assert.ok(game.press()<55);
 assert.equal(p.tacticStatus('away').current.tempo,80);
});

test('deeper tactical controls persist and alter real phase decisions',()=>{
 const clubs=fullDraft(1),make=t=>beta.play(clubs,[t,{}],clubs.map(beta.plan433));
 const normal=make({}),press=make({lossReaction:'counterpress'}),retreat=make({lossReaction:'regroup'});
 assert.equal(press.frame.managerTactics.home.lossReaction,'counterpress');
 assert.equal(retreat.frame.managerTactics.home.lossReaction,'regroup');
 let observed=false;
 for(let n=0;n<1200;n++){
  const a=press.step(),b=retreat.step();normal.step();
  if(press.press()-retreat.press()>=30&&a.phase==='open_play'&&b.phase==='open_play'){observed=true;break}
 }
 assert.ok(observed,'counterpress and regroup must alter effective pressing');
 const short=make({goalKick:'short'}),long=make({goalKick:'long'});
 assert.equal(short.seed,long.seed);
 let shortCount=0,longCount=0,shortTotal=0,longTotal=0;
 for(let i=0;i<4800;i++){
  for(const e of short.step().events)if(e.type==='goal_kick'&&e.teamSide==='home'&&['short_build_up','long_kick'].includes(e.outcome)){shortTotal++;if(e.outcome==='short_build_up')shortCount++}
  for(const e of long.step().events)if(e.type==='goal_kick'&&e.teamSide==='home'&&['short_build_up','long_kick'].includes(e.outcome)){longTotal++;if(e.outcome==='long_kick')longCount++}
 }
 assert.ok(shortTotal>0&&longTotal>0,'fixture has goal kicks');
 assert.ok(longCount/longTotal>1-shortCount/shortTotal,'long instruction must increase long distributions');
 assert.ok(short.requestTactics('home',{mentality:'attacking',pressTrap:'wide',lossReaction:'regroup',goalKick:'long'}));
 const f=short.step();
 assert.equal(f.managerTactics.home.mentality,'attacking');assert.equal(f.managerTactics.home.pressTrap,'wide');
 assert.equal(f.managerTactics.home.lossReaction,'regroup');assert.equal(f.managerTactics.home.goalKick,'long');
 assert.equal(f.managerTactics.away.goalKick,'auto');
});

test('set-piece awards and deliveries do not double the corner statistic',()=>{
 const stats=beta.createWatchStats(),prev=frame(1,52);
 const award=frame(1.25,52,[{type:'corner',teamSide:'home',restartStage:'awarded',outcome:'goal_line'}]);
 const taken=frame(1.5,52,[{type:'corner',teamSide:'home',restartStage:'taken',outcome:'near_post'}]);
 stats.record(prev,award);stats.record(award,taken);
 assert.equal(stats.view().home.corner,1);
});
