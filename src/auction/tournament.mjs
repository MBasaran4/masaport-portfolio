
import * as b from './local/beta.mjs';
import {applyTactical,advanceTactical,tacticalView,checkpointTactical,restoreTactical} from './tactical-online.mjs';
const invalid=()=>{throw Error('invalid tournament action')};
const nums=n=>Array.from({length:n},(_,i)=>i);
function shuffle(a,rng){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
export function leagueRounds(ids,legs=1){
 const teams=ids.slice(),rounds=[],n=teams.length;
 if(n%2)teams.push(null);
 for(let k=0;k<teams.length-1;k++){
  const pairs=[];
  for(let j=0;j<teams.length/2;j++){const a=teams[j],z=teams[teams.length-1-j];if(a!==null&&z!==null){const ai=ids.indexOf(a),zi=ids.indexOf(z),diff=(zi-ai+n)%n;const aHome=diff<n/2||diff===n/2&&ai<zi;pairs.push(aHome?[a,z]:[z,a])}}
  rounds.push(pairs);teams.splice(1,0,teams.pop());
 }
 return legs===2?rounds.concat(rounds.map(r=>r.map(([a,z])=>[z,a]))):rounds;
}
export function cupRound(ids){
 const size=2**Math.ceil(Math.log2(ids.length)),byes=size-ids.length,result=[];
 for(let i=0;i<byes;i++)result.push([ids[i],null]);
 for(let i=byes;i<ids.length;i+=2)result.push([ids[i],ids[i+1]]);
 return result;
}
export function competitionStandings(ids,results){
 const rows=new Map(ids.map(seat=>[seat,{seat,played:0,w:0,d:0,l:0,gf:0,ga:0,gd:0,points:0,form:[]}]));
 for(const f of results){
  if(!f.score||!rows.has(f.home)||!rows.has(f.away))continue;
  for(const [i,seat] of [f.home,f.away].entries()){
   const r=rows.get(seat),gf=f.score[i],ga=f.score[1-i];r.played++;r.gf+=gf;r.ga+=ga;r.gd=r.gf-r.ga;const outcome=gf>ga?'w':gf===ga?'d':'l';r[outcome]++;r.points+=outcome==='w'?3:outcome==='d'?1:0;r.form.push(outcome);r.form=r.form.slice(-5);
  }
 }
 return [...rows.values()].sort((a,z)=>z.points-a.points||z.gd-a.gd||z.gf-a.gf||ids.indexOf(a.seat)-ids.indexOf(z.seat));
}
function makeFixture(t,home,away){
 const id=++t.fixtureId;
 const fixture={id,home,away,round:t.round,result:null,game:null};
 if(away===null){fixture.result={score:null,winner:home,shootout:null,bye:true,players:[]};return fixture}
 const clubs=[t.draft.clubs[home],t.draft.clubs[away]];
 fixture.game={phase:'tactics',draft:{format:'market',clubs,pool:[],turn:null,n:36,budget:t.draft.budget},plans:[null,null],tactics:[null,null],match:null};
 return fixture;
}
function beginRound(t,pairs){
 t.round++;t.phase='round';t.live=pairs.map(([home,away])=>makeFixture(t,home,away));t.rounds.push(t.live);
 t.roundStarted=Date.now();
}
function afterDraft(t){
 t.order=shuffle(nums(t.count),t.rng);
 if(t.kind==='league'){t.schedule=leagueRounds(t.order,t.legs);beginRound(t,t.schedule[0]);}
 else if(t.kind==='groups'){
  t.groups=[t.order.slice(0,4),t.order.slice(4)];const a=leagueRounds(t.groups[0]),z=leagueRounds(t.groups[1]);
  t.schedule=a.map((p,i)=>p.concat(z[i]));beginRound(t,t.schedule[0]);
 }else beginRound(t,cupRound(t.order));
}
export function createTournament({count,kind,budget,legs=1,seconds=60,names,name='MasaPort Turnuvası'},rng=Math.random){
 if(![4,6,8].includes(count)||!['league','cup','groups'].includes(kind)||kind==='groups'&&count!==8||
    ![1,2].includes(legs)||![30,60,90].includes(seconds)||!Array.isArray(names)||names.length!==count)invalid();
 return {count,kind,name,legs,seconds,rng,draft:b.tournamentDraft(names.map(name=>({name})),budget),phase:'waiting',deadline:null,round:0,fixtureId:0,rounds:[],live:[],order:[],schedule:[],groups:null,champion:null,plans:[],auto:[],roundStarted:0};
}
export function startTournament(t,seat,now=Date.now()){
 if(t.phase!=='waiting'||seat!==0)invalid();t.phase='draft';t.deadline=now+t.seconds*1000;
}
export function tournamentPick(t,seat,id,now=Date.now(),auto=false){
 if(t.phase!=='draft'||t.draft.turn!==seat||!b.pick(t.draft,id))invalid();
 if(auto)t.auto.push({seat,id,n:t.draft.n});
 if(t.draft.turn===null){t.deadline=null;afterDraft(t)}
 else t.deadline=now+t.seconds*1000;
}
function autoPick(t,now){const d=t.draft,valid=d.pool.filter(p=>b.legal(d,p)).sort((a,z)=>z.rating-a.rating||a.cost-z.cost||a.id-z.id);if(!valid.length)invalid();tournamentPick(t,d.turn,valid[0].id,now,true)}
export function penaltyShootout(f,t){
 const m=f.game.match,frame=m.p.frame,plans=f.game.plans,teams=f.game.draft.clubs;
 let seed=(m.game.seed+Math.imul(f.id,2654435761))>>>0;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const players=['home','away'].map((side,i)=>frame.players.filter(p=>p.teamSide===side).map(p=>plans[i].slots.find(q=>plans[i].numbers[q.id]===p.playerNumber)).filter(Boolean));
 const keepers=players.map((list,i)=>list.find(p=>p.pos==='KL')||teams[i].squad.find(p=>p.pos==='KL'));
 const takers=players.map(list=>list.filter(p=>p.pos!=='KL').sort((a,z)=>b.skills(z,'ST').penaltyTaking-b.skills(a,'ST').penaltyTaking||a.id-z.id));
 const score=[0,0],kicks=[[],[]];
 for(let k=0;k<5||score[0]===score[1];k++){
  for(let i=0;i<2;i++){
   const p=takers[i][k%takers[i].length]||keepers[i],s=b.skills(p,'ST'),g=b.skills(keepers[1-i],'GK');
   const prob=Math.max(.48,Math.min(.92,.74+(s.penaltyTaking+s.composure-g.reflexes-g.oneOnOnes)*.012));
   const goal=random()<prob;if(goal)score[i]++;kicks[i].push({name:p.name,goal});
   if(k<5){const left=[5-kicks[0].length,5-kicks[1].length];if(score[0]>score[1]+left[1]||score[1]>score[0]+left[0])return {score,kicks,winner:score[0]>score[1]?f.home:f.away}}
  }
 }
 return {score,kicks,winner:score[0]>score[1]?f.home:f.away};
}
function closeFixture(t,f){
 const game=f.game,m=game.match,view=m.ledger.view(),score=[m.p.frame.score.home,m.p.frame.score.away];
 const knock=t.kind==='cup'||t.kind==='groups'&&t.round>3;
 const shootout=knock&&score[0]===score[1]?penaltyShootout(f,t):null;
 const winner=shootout?shootout.winner:score[0]>score[1]?f.home:score[1]>score[0]?f.away:null;
 const players=['home','away'].flatMap((side,i)=>view[side].starters.concat(view[side].bench).filter(p=>p.seconds>0).map(p=>({id:game.plans[i].slots.find(q=>game.plans[i].numbers[q.id]===p.number)?.id,name:p.name,seat:i?f.away:f.home,goals:p.goals,assists:p.assists,rating:p.rating,seconds:p.seconds})));
 for(const [i,seat] of [f.home,f.away].entries()){
  const p=game.plans[i];t.plans[seat]={plan:{...p,ready:false},tactics:{...m.p.tacticStatus(i?'away':'home').current}};
 }
 f.result={score,winner,shootout,players,stats:m.stats.view()};f.game=null;
}
function results(t){return t.rounds.flat().filter(f=>f.result&&!f.result.bye).map(f=>({home:f.home,away:f.away,...f.result}))}
export function finishRound(t,seat,allowOther=false){
 if(t.phase!=='round'||seat!==0&&!allowOther||!t.live.every(f=>f.result))invalid();
 if(t.kind==='league'||t.kind==='groups'&&t.round<3){
  if(t.round<t.schedule.length){beginRound(t,t.schedule[t.round]);return}
  t.champion=competitionStandings(t.order,results(t))[0].seat;t.phase='done';return;
 }
 if(t.kind==='groups'&&t.round===3){
  const [a,z]=t.groups.map(ids=>competitionStandings(ids,results(t)));
  beginRound(t,[[a[0].seat,z[1].seat],[z[0].seat,a[1].seat]]);return;
 }
 const winners=t.live.map(f=>f.result.winner);
 if(winners.length===1){t.phase='done';t.champion=winners[0];return}
 beginRound(t,cupRound(winners));
}
function ownFixture(t,seat){return t.live.find(f=>f.away!==null&&(f.home===seat||f.away===seat))}
function readyPayload(t,seat,club){
 const p=t.plans[seat]?.plan||b.plan433(club),tactics=t.plans[seat]?.tactics||b.defaultMatchTactics;
 return {shape:p.shape,slots:p.slots.map(q=>q.id),cells:p.cells,jobs:p.jobs,tactics:{...tactics,counter:p.counter}};
}
export function applyTournament(t,seat,op,value,connected,now=Date.now()){
 if(op==='start'&&t.phase==='waiting'&&connected.every(Boolean)){startTournament(t,seat,now);return}
 if(op==='pick'){tournamentPick(t,seat,value,now);return}
 if(op==='nextRound'){finishRound(t,seat,!connected[0]);return}
 if(t.phase!=='round')invalid();
 const f=ownFixture(t,seat);if(!f||f.result)invalid();
 const side=f.home===seat?0:1;
 applyTactical(f.game,side,op,value);
}
export function advanceTournament(t,connected,away,now=Date.now(),scale=1){
 if(t.phase==='draft'){
  if(now>=t.deadline){autoPick(t,now);return true}
  const display=Math.ceil((t.deadline-now)/1000);if(display!==t.lastCountdown){t.lastCountdown=display;return true}return false;
 }
 if(t.phase!=='round')return false;
 let changed=false;
 for(const f of t.live){
  if(!f.game||f.result)continue;
  const pair=[f.home,f.away],can=p=>connected[p]||away[p]&&now-away[p]>=30000;
  if(f.game.phase==='tactics'){
   for(const [side,seat] of pair.entries())if(!connected[seat]&&can(seat)&&!f.game.plans[side]){
    applyTactical(f.game,side,'ready11',readyPayload(t,seat,t.draft.clubs[seat]));changed=true;
   }
  }
  if(f.game.phase==='match'){
   if(!connected[f.home]&&can(f.home)&&f.game.match.paused){f.game.match.paused=false;changed=true}
   if(advanceTactical(f.game,pair.every(can),now,scale))changed=true;
   if(f.game.phase==='done'){closeFixture(t,f);changed=true;}
  }
 }
 return changed;
}
const leaderboardCache=new WeakMap();
function leaderboard(t){
 const completed=results(t),cached=leaderboardCache.get(t);if(cached?.count===completed.length)return cached.value;
 const map=new Map();
 for(const r of completed)for(const p of r.players||[]){
  const old=map.get(p.id)||{id:p.id,name:p.name,seat:p.seat,goals:0,assists:0,matches:0,rating:0,rated:0};
  old.goals+=p.goals;old.assists+=p.assists;old.matches++;if(p.rating!==null){old.rating+=p.rating;old.rated++}map.set(p.id,old);
 }
 const rows=[...map.values()].map(p=>({...p,rating:p.rated?Math.round(p.rating/p.rated*10)/10:null}));
 const value={goals:rows.filter(p=>p.goals).sort((a,z)=>z.goals-a.goals||z.assists-a.assists).slice(0,10),assists:rows.filter(p=>p.assists).sort((a,z)=>z.assists-a.assists||z.goals-a.goals).slice(0,10),ratings:rows.filter(p=>p.rating!==null).sort((a,z)=>z.rating-a.rating||z.matches-a.matches).slice(0,10)};leaderboardCache.set(t,{count:completed.length,value});return value;
}
export function tournamentView(t,seat){
 const groups=t.groups,groupResults=t.rounds.slice(0,3).flat().filter(f=>f.result?.score).map(f=>({home:f.home,away:f.away,...f.result})),standings=t.kind==='league'?[{name:'Lig',rows:competitionStandings(t.order.length?t.order:nums(t.count),results(t))}]:groups?groups.map((ids,i)=>({name:'Grup '+(i?'B':'A'),rows:competitionStandings(ids,groupResults)})):[];
 const rounds=t.rounds.map(r=>r.map(f=>({id:f.id,round:f.round,home:f.home,away:f.away,minute:f.game?.match?Math.floor(f.game.match.p.frame.time/60):null,score:f.result?.score??(f.game?.match?[f.game.match.p.frame.score.home,f.game.match.p.frame.score.away]:null),winner:f.result?.winner??null,shootout:f.result?.shootout?.score??null,done:!!f.result,bye:!!f.result?.bye,phase:f.game?.phase??'done'})));
 // Include upcoming league calendar, not only already played rounds.
 if(t.schedule.length>rounds.length)for(let i=rounds.length;i<t.schedule.length;i++)rounds.push(t.schedule[i].map(([home,away])=>({home,away,score:null,winner:null,done:false,phase:'upcoming'})));
 const ongoing=t.live.filter(f=>!f.result&&f.game?.match).map(f=>({home:f.home,away:f.away,score:[f.game.match.p.frame.score.home,f.game.match.p.frame.score.away]}));
 const liveStandings=ongoing.length&&(t.kind==='league'||t.kind==='groups'&&t.round<=3)?standings.map((g,i)=>({name:g.name,rows:competitionStandings(t.kind==='league'?t.order:t.groups[i],(t.kind==='league'?results(t):groupResults).concat(ongoing))})):null;
 const comp={name:t.name,kind:t.kind,count:t.count,legs:t.legs,seconds:t.seconds,secondsLeft:t.deadline===null?null:Math.max(0,Math.ceil((t.deadline-Date.now())/1000)),round:t.round,rounds,roundDone:t.live.length>0&&t.live.every(f=>f.result),standings,liveStandings,leaderboard:leaderboard(t),champion:t.champion,clubs:t.draft.clubs.map(c=>({name:c.name,cash:c.cash,count:c.squad.length})),managerSeat:seat,deadline:t.deadline,lastAuto:t.auto.at(-1)||null,recoveredAt:t.recoveredAt||null,restartedFixtures:t.restartedFixtures||[]};
 const basic={format:'tactical',tournament:comp,seat,teams:t.draft.clubs,budget:t.draft.budget,ready:[],match:null,draft:t.phase==='draft'?t.draft:null,ownPlan:null,ownTactics:null};
 if(t.phase==='waiting'||t.phase==='draft')return {...basic,phase:t.phase};
 const f=ownFixture(t,seat);
 if(t.phase!=='done'&&f&&!f.result){
  const localSeat=f.home===seat?0:1,view=tacticalView(f.game,localSeat);
  const saved=t.plans[seat];
  return {...basic,...view,seat:localSeat,fixtureId:f.id,pair:[f.home,f.away],tournament:comp,
   savedPlan:view.phase==='tactics'&&!view.ownPlan?saved?.plan??null:null,savedTactics:view.phase==='tactics'&&!view.ownPlan?saved?.tactics??null:null};
 }
 return {...basic,phase:'competition'};
}


export function tournamentRoomExpiry(members,phase,now,grace){
 const expired=m=>!!m&&!m.ws&&m.away>0&&now-m.away>=grace;
 if((phase==='waiting'&&expired(members[0]))||members.every(m=>!m||expired(m)))return {discard:true,release:[]};
 const release=phase==='waiting'?members.flatMap((m,i)=>i>0&&expired(m)?[i]:[]):[];
 return {discard:false,release};
}



export function checkpointTournament(t,now=Date.now()){
 const {rng,live,rounds,...data}=t;
 return {version:1,...data,deadlineLeft:t.deadline===null?null:Math.max(0,Math.min(t.seconds*1000,t.deadline-now)),
  rounds:rounds.map(round=>round.map(f=>({...f,game:f.game?checkpointTactical(f.game):null})))};
}
export function restoreTournament(saved,rng=Math.random){
 if(saved?.version!==1||![4,6,8].includes(saved.count)||!['league','cup','groups'].includes(saved.kind)||
   !['waiting','draft','round','done'].includes(saved.phase)||saved.draft?.clubs?.length!==saved.count||!Array.isArray(saved.rounds)||saved.rounds.length>14)invalid();
 const {version,deadlineLeft,rounds,...data}=structuredClone(saved);
 const t={...data,rng,live:[],rounds:[],deadline:deadlineLeft===null?null:Date.now()+Math.max(0,Math.min(saved.seconds*1000,deadlineLeft)),roundStarted:Date.now(),restartedFixtures:[]};
 for(const round of rounds){
  t.rounds.push(round.map(f=>{
   if(!f.game)return f;
   try{return {...f,game:restoreTactical(f.game)}}
   catch{
    // Engine changes across software versions can invalidate replay. Keep the
    // tournament and completed results; only the unfinished fixture is reset.
    const cp=f.game.match;
    if(!cp)throw Error('Invalid pre-match checkpoint');
    for(const [i,seat] of [f.home,f.away].entries())t.plans[seat]={plan:{...cp.initialPlans[i],ready:false},tactics:cp.initialTactics[i]};
    t.restartedFixtures.push(f.id);
    return {...f,game:{phase:'tactics',draft:f.game.draft,plans:[null,null],tactics:[null,null],match:null}};
   }
  }));
 }
 t.live=t.rounds.at(-1)||[];t.recoveredAt=Date.now();return t;
}
