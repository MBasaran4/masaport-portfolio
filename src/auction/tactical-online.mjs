
import * as b from './local/beta.mjs';
import {createHash} from 'node:crypto';
const sides=['home','away'];
const invalid=()=>{throw Error('invalid tactical action')};
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const fields=b.matchTacticGroups.flatMap(g=>g.fields);
const rateModes=['auto','1','4','12','30','60'];
export function createTactical(names,budget){
 return {phase:'waiting',draft:b.marketDraft(names.map(name=>({name})),budget),plans:[null,null],tactics:[null,null],match:null};
}
function decodePlan(club,value){
 if(!object(value)||!Object.hasOwn(b.formations,value.shape)||!Array.isArray(value.slots)||value.slots.length!==18||
    !Array.isArray(value.cells)||value.cells.length!==11||new Set(value.cells).size!==11||
    value.cells.some(c=>!Number.isInteger(c)||c<0||c>=b.gridColumns*b.gridRows)||value.cells[0]<56||
    !object(value.jobs)||!object(value.tactics)||Object.keys(value.tactics).length!==fields.length)invalid();
 const plan=b.plan433(club),byId=new Map(club.squad.map(p=>[p.id,p]));
 if(new Set(value.slots).size!==18||value.slots.some((id,i)=>!byId.has(id)||(!plan.flexible&&byId.get(id).pos!==plan.slots[i].pos))||byId.get(value.slots[0])?.pos!=='KL')invalid();
 if(!fields.every(f=>f.options.some(([v])=>v===value.tactics[f.key])))invalid();
 b.reshape(plan,value.shape);plan.slots=value.slots.map(id=>byId.get(id));
 plan.custom=value.cells.some((c,i)=>c!==plan.cells[i]);plan.cells=[...value.cells];
 for(const [id,job] of Object.entries(value.jobs)){
  const n=plan.slots.findIndex(p=>String(p.id)===id);
  if(n<0||n>=11||typeof job!=='string'||!b.setJob(plan,n,job))invalid();
 }
 plan.counter=value.tactics.counter;plan.ready=true;
 return {plan,tactics:{...value.tactics}};
}
export function createQuickTactical(clubs,coaches){
 const t={quick:true,phase:'match',draft:{clubs:clubs.map(c=>({...c,coachName:coaches[c.coach].name})),budget:null},plans:[null,null],tactics:clubs.map(c=>b.quickCoachTactics(coaches[c.coach].key)),match:null};
 begin(t);return t;
}
function begin(t){
 const initialPlans=structuredClone(t.plans),initialTactics=structuredClone(t.tactics),game=b.play(t.draft.clubs,t.tactics,t.plans),p=b.watchPlayback(game,game.rules);
 t.match={game,p,initialPlans,initialTactics,steps:0,actions:[],probedAutoAt:-1,stats:b.createWatchStats(),ledger:b.createMatchLedger(t.plans,game.frame,t.quick?t.draft.clubs:null),goals:b.createGoalTracker(),log:[],seq:0,lastGoal:null,...(t.quick?{goalHistory:[]}:{}),paused:false,rate:'auto',effectiveRate:1.25,carry:0,holdUntil:0,lastTick:Date.now()};
 t.phase='match';
}
export function applyTactical(t,seat,op,value){
 if(t.phase==='waiting'&&op==='start'&&seat===0){t.phase='draft';return}
 if(t.phase==='draft'&&op==='pick'&&t.draft.turn===seat&&Number.isSafeInteger(value)){
  if(!b.pick(t.draft,value))invalid();
  if(t.draft.turn===null)t.phase='tactics';
  return;
 }
 if(t.phase==='tactics'&&op==='ready11'&&!t.plans[seat]){
  const {plan,tactics}=decodePlan(t.draft.clubs[seat],value);
  t.plans[seat]=plan;t.tactics[seat]=tactics;
  if(t.plans.every(Boolean))begin(t);
  return;
 }
 if(t.phase!=='match')invalid();
 const m=t.match,p=m.p,side=sides[seat];
 if(m.actions.length>=4000&&op!=='pause11')invalid();
 const remember=()=>m.actions.push({step:m.steps,seat,op,value:structuredClone(value),probe:m.probedAutoAt===m.steps});
 if(op==='pause11'&&seat===0&&typeof value==='boolean'){m.paused=value;m.carry=0;return}
 if(op==='rate11'&&seat===0&&rateModes.includes(value)){remember();m.rate=value;m.carry=0;return}
 if(!t.quick&&op==='tactics11'&&p.changeTactics(side,value)){remember();return}
 if(op==='shout11'&&p.shout(side,value)){remember();return}
 if(op==='sub11'&&object(value)&&Number.isSafeInteger(value.out)&&Number.isSafeInteger(value.in)&&p.substitute(side,value.out,value.in)){remember();return}
 invalid();
}
const labels={goal:'Gol',pass:'Pas',shot:'Şut',save:'Kurtarış',foul:'Faul',corner:'Korner',tackle:'Müdahale',interception:'Pas arası',kickoff:'Santra',offside:'Ofsayt',throw_in:'Taç',free_kick:'Serbest vuruş',penalty:'Penaltı',goal_kick:'Kale vuruşu',yellow_card:'Sarı kart',red_card:'Kırmızı kart'};
function append(m,frame,text,type){
 m.log.push({seq:++m.seq,time:frame.time,text,type});if(m.log.length>150)m.log.shift();
}
function record(m,prev,frame,now,clubs){
 const goals=m.goals.record(frame);m.stats.record(prev,frame);m.ledger.record(prev,frame,goals);
 for(const e of frame.events||[]){
  const player=frame.players.find(p=>p.id===e.playerId)?.playerName||e.player?.info?.name||'',team=clubs[e.teamSide==='away'?1:0].name;
  if(e.type==='substitution')append(m,frame,(e.outcome==='manual_manager_request'?'Manuel':'Otomatik')+' değişiklik · '+player+' / '+(e.secondaryPlayer?.info?.name||''),e.type);
  else if(e.type==='sub_rejected')append(m,frame,team+' · Değişiklik uygulanamadı',e.type);
  else if(e.type==='manager_tactics')append(m,frame,team+' · Taktik güncellendi',e.type);
  else if(e.type==='manager_shout'||e.type==='manager_end')append(m,frame,team+' · '+(b.coachCommands[e.outcome]?.label||''),e.type);
  else if(labels[e.type]&&e.type!=='goal')append(m,frame,labels[e.type]+(e.restartStage==='awarded'?' kazanıldı · ':e.restartStage==='taken'?' kullanıldı · ':' ')+player,e.type);
 }
 for(const goal of goals){
  append(m,frame,'GOL! '+goal.scorer+' · '+clubs[goal.teamSide==='away'?1:0].name+(goal.assist?' · Asist: '+goal.assist:''),'goal');
  m.lastGoal={...goal,seq:m.seq};if(m.goalHistory)m.goalHistory.push(m.lastGoal);m.holdUntil=now+2500;m.carry=0;
 }
 return goals.length;
}
export function advanceTactical(t,connected,now=Date.now(),scale=1){
 if(t.phase!=='match')return false;
 const m=t.match,elapsed=Math.min(.2,Math.max(0,(now-m.lastTick)/1000));m.lastTick=now;
 if(!connected||m.paused||now<m.holdUntil){m.carry=0;return false}
 m.carry+=elapsed/Math.max(.01,scale);
 let changed=false;
 for(let i=0;i<120;i++){
  if(m.rate==='auto')m.probedAutoAt=m.steps;
  m.effectiveRate=m.p.rate(m.rate);
  const cost=.25/m.effectiveRate;if(m.carry<cost)break;
  m.carry-=cost;const before=m.p.frame,frame=m.p.step();m.steps++;changed=true;
  const goal=record(m,before,frame,now,t.draft.clubs);
  if(frame.period==='ended'){
   if(t.quick&&frame.score.home===frame.score.away){m.shootout=b.quickShootout(t.draft.clubs,m.game.seed);for(const k of m.shootout.kicks)append(m,frame,'Penaltı · '+k.name+(k.goal?' gol':' kurtarıldı'),'penalty');}
   t.phase='done';m.paused=true;break;
  }
  if(goal)break;
 }
 // A busy server never accumulates unbounded simulation debt.
 m.carry=Math.min(m.carry,.25);
 return changed;
}
export function tacticalView(t,seat){
 const d=t.draft,ready=t.quick?[true,true]:t.plans.map(Boolean);
 const base={format:'tactical',...(t.quick?{quick:true}:{}),phase:t.phase,budget:d.budget,ready,
  draft:t.match?null:{...d,pool:t.phase==='tactics'?[]:d.pool},
  ownPlan:t.phase==='tactics'?t.plans[seat]:null,ownTactics:t.phase==='tactics'?t.tactics[seat]:null,
  teams:d.clubs};
 if(!t.match)return {...base,match:null};
 const m=t.match,f=m.p.frame;
 const controls=Object.fromEntries(sides.map(s=>[s,{coach:m.p.coachStatus(s),tactics:m.p.tacticStatus(s),sub:m.p.subStatus(s),options:Object.fromEntries(f.players.filter(p=>p.teamSide===s).map(p=>[p.playerNumber,m.p.subOptions(s,p.playerNumber)]))}]));
 const r=m.game.rules,rules=Object.fromEntries(['players','length','width','clearance','boxDepth','boxWidth','goalWidth'].map(k=>[k,r[k]]));
 const frame={time:f.time,phase:f.phase,period:f.period,score:f.score,ball:{x:f.ball.x,y:f.ball.y},players:f.players.map(p=>({id:p.id,playerName:p.playerName,playerNumber:p.playerNumber,teamSide:p.teamSide,x:p.x,y:p.y,roleName:p.roleName}))};
 return {...base,match:{frame,rules,controls,stats:m.stats.view(),ledger:m.ledger.view(),seq:m.seq,log:m.log,lastGoal:m.lastGoal,...(t.quick?{shootout:m.shootout||null,goalHistory:m.goalHistory}:{}),paused:m.paused,rate:m.rate,effectiveRate:m.effectiveRate,goalHold:Date.now()<m.holdUntil}};
}


function matchCheck(t){
 const s=tacticalView(t,0).match;
 return createHash('sha256').update(JSON.stringify([s.frame,s.stats,s.ledger,s.controls,s.seq,s.lastGoal])).digest('hex');
}
// A checkpoint is deliberately data-only, never the cyclic engine or closures.
export function checkpointTactical(t){
 const m=t.match;
 return {phase:t.phase,draft:t.draft,plans:t.plans,tactics:t.tactics,match:m?{
  initialPlans:m.initialPlans,initialTactics:m.initialTactics,steps:m.steps,actions:m.actions,
  probeStep:m.probedAutoAt,paused:m.paused,rate:m.rate,effectiveRate:m.effectiveRate,holdMs:Math.max(0,m.holdUntil-Date.now()),digest:matchCheck(t)
 }:null};
}
export function restoreTactical(saved){
 const t={phase:saved.phase,draft:saved.draft,plans:saved.plans,tactics:saved.tactics,match:null};
 if(!saved.match)return t;
 const cp=saved.match;
 if(!Number.isSafeInteger(cp.steps)||cp.steps<0||cp.steps>30000||!Array.isArray(cp.actions)||cp.actions.length>4000)invalid();
 t.plans=structuredClone(cp.initialPlans);t.tactics=structuredClone(cp.initialTactics);begin(t);
 const m=t.match;let j=0;
 for(let step=0;step<=cp.steps;step++){
  while(j<cp.actions.length&&cp.actions[j].step===step){
   const a=cp.actions[j++];if(a.probe){m.probedAutoAt=m.steps;m.p.rate('auto');}
   applyTactical(t,a.seat,a.op,a.value);
  }
  if(step===cp.steps)break;
  if(m.rate==='auto')m.probedAutoAt=m.steps;
  m.effectiveRate=m.p.rate(m.rate);
  const prev=m.p.frame,frame=m.p.step();m.steps++;record(m,prev,frame,0,t.draft.clubs);
  if(frame.period==='ended'&&step+1<cp.steps)invalid();
 }
 if(j!==cp.actions.length)invalid();
 if(cp.probeStep===cp.steps){m.probedAutoAt=m.steps;m.p.rate('auto');}
 m.paused=!!cp.paused;m.rate=cp.rate;m.effectiveRate=cp.effectiveRate??(m.rate==='auto'?1.25:Number(m.rate));m.holdUntil=Date.now()+Math.min(2500,cp.holdMs||0);m.lastTick=Date.now();m.carry=0;
 t.phase=saved.phase;
 if(matchCheck(t)!==cp.digest)throw Error('Tactical checkpoint diverged');
 return t;
}
