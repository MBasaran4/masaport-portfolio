import {simulation,five} from './match.mjs';

export function lab({rosters,layout=false,scan=false,carry=false,bisect=false,plant=false,matchTempo=false,context=false,identity=null,arc=false,depth=false,sweptBlock=false,screening=false,anticipate=false,rebound=false,measured=false,physicalDuels=false,contactGeometry=false,boxShape=false,penetration=false,stable=false,calibration=false,integrated=false,rules=five,seed=1,variant='standard',patch={},seconds,support=true,defence=false,modern=false,fixed=false,position=false,chain=false,phases=false,organisation=false,through=false,range=false,rhythm="",shape2=false,journey=false,pressureStyle=null,traceRuns=false,observe,scene="",restart=false,side="home",liveDecisions=true}={}){
  if(scan)carry=true;
  if(carry)bisect=true;
  if(bisect)plant=true;
  if(plant||matchTempo)sweptBlock=true;
  if(identity)sweptBlock=true;
  if(arc)depth=false,sweptBlock=true;
  if(depth)sweptBlock=true;
  if(sweptBlock)screening=true;
  if(screening)anticipate=true;
  if(anticipate)rebound=true;
  if(rebound)measured=true;
  if(measured)physicalDuels=true;
  if(physicalDuels)contactGeometry=true;
  if(contactGeometry)boxShape=true;
  if(boxShape)penetration=true;
  if(penetration)stable=true;
  if(stable)integrated=calibration=true;
  if(integrated){
    modern=fixed=position=chain=phases=organisation=through=range=shape2=journey=true;
    pressureStyle='contest';rhythm='link';
  }
  const teams=rosters;
  // Synthetic finishing duel or a strong home squad against a novice side.
  for(const [i,team] of teams.entries()) for(const p of team.players){
    if(variant==='attack') Object.assign(p.skills,{finishing:20,longShots:19,pace:18,dribbling:18,passing:18,marking:7,tackling:7,reflexes:8,handling:8});
    if(variant==='gap') for(const k of Object.keys(p.skills))
      if(k!=='aggression') p.skills[k]=Math.min(20,Math.max(1,p.skills[k]+(i?-4:4)));
  }
  if(identity){
    const forward=teams[0].players.find(p=>p.role==='ST');
    const keys=['vision','decisions','passing','firstTouch','technique','pace','acceleration','agility','dribbling','stamina'];
    keys.forEach((key,i)=>forward.skills[key]=((i<5)===(identity==='link'))?17:9);
  }
  const e=simulation({rules,teams,seed,seconds});
  if(identity){
    e.identity=identity;
    e.state.players.find(p=>p.side==='home'&&p.role===Position.ST).preference=identity;
  }
  e.context=context&&!!identity;
  e.arc=arc;e.barHeight=rules.players===5?2:2.44;
  e.sweptBlock=sweptBlock;
  e.anticipate=anticipate;
  e.rebound=rebound;
  e.measured=measured;
  e.physicalDuels=physicalDuels;
  e.contactGeometry=contactGeometry;
  e.liveDecisions=liveDecisions;
  e.fixedKeeper=fixed;
  if(support)enable(e);
  if(defence){
    const decide=e.decidePlayerIntents.bind(e);
    e.decidePlayerIntents=()=>{decide();shape(e)};
  }
  if(position){
    const decide=e.decidePlayerIntents.bind(e);
    e.decidePlayerIntents=()=>{decide();positionKeeper(e,stable&&rules.players===11)};
  }
  e.carry=carry;
  if(carry){
    const foul=e.resolveFoul.bind(e);
    e.resolveFoul=(d,o)=>{
      const contact=e.snapshot([]);
      const events=foul(d,o);
      if(events.some(v=>v.type==='foul')&&!events.some(v=>v.type==='advantage'))e.foulFrame=contact;
      return events;
    };
  }
  e.bisect=bisect&&rules.players===11;
  e.plant=plant&&rules.players===11;
  if(matchTempo&&rules.players===11)restartTravel(e);
  if(layout)restartLayout(e,rules);
  let frame=e.start();
  observe?.(e);
  if(Object.keys(patch).length)e.applyTacticalChange('home',patch);
  if(scene){place(e,scene,side,restart);frame=e.snapshot([])}
  installChoices(e,modern,scene);
  if(chain){e.chain=true;traceFinish(e,integrated)}
  if(phases)phasesFor(e,defence);
  if(organisation&&phases)organise(e,defence);
  if(through||traceRuns)throughExperiment(e,through,penetration&&rules.players===11);
  if(range)rangeExperiment(e);
  if(shape2&&phases&&organisation)refineShape(e,boxShape&&rules.players===11);
  if(pressureStyle)pressureLayer(e,pressureStyle);
  if(pressureStyle==='contest')approachLayer(e);
  if(rhythm)rhythmLayer(e,rhythm);
  if(screening)screenRebound(e,rules);
  if(depth)protectDepth(e,rules);
  if(journey)journeyLayer(e,pressureStyle==='window'||pressureStyle==='contest');
  if(integrated&&calibration&&rules.players===11)trackFlight(e);
  if(scan)installScan(e);
  if(e.setFeet)installFeet(e);
  if(e.timing)installTiming(e);
  const stats={shots:0,passes:0,distance:0,depth:0,press:0,ticks:0};
  return {
    get trace(){return e.trace},
    get review(){return e.review},
    get frame(){return frame},stats,
    step(){
      if(frame.period==='ended')return frame;
      e.flight=null;e.flow=null;
      if(physicalDuels)e.duelStart=new Map(e.state.players.map(p=>[p,{x:p.x,y:p.y}]));
      const {snapshot:s,events}=e.tick();
      // Canonical metre precision at lab tick boundaries, before the next decision.
      if(stable&&rules.players===11){
        for(const point of [...e.state.players,e.state.ball]){
          point.x=Math.round(point.x*1e9)/1e9;
          point.y=Math.round(point.y*1e9)/1e9;
        }
      }
      e.afterContest?.(s);
      if(integrated&&e.restartStrike){
        s.restartStrike=true;e.restartStrike=false;
        if(!events.some(v=>v.type==='shot'))stats.shots++;
      }
      if(e.foulFrame){s.foulFrame=e.foulFrame;e.foulFrame=null}
      if(e.flight)s.flight=e.flight;
      if(e.flow)s.flow=e.flow;
      e.snapshots.length=0;
      frame=s;
      for(const event of events){
        if(event.type==='shot')stats.shots++;
        if(event.type!=='pass'||!event.playerId?.startsWith('home-'))continue;
        const target=s.players.find(p=>p.id===event.secondaryPlayerId);
        if(target){
          stats.passes++;
          stats.distance+=Math.hypot(target.x-event.position.x,target.y-event.position.y);
        }
      }
      if(s.phase==='open_play'&&s.possession?.teamSide==='away'){
        const field=s.players.filter(p=>p.teamSide==='home'&&p.roleName!=='GK');
        if(field.length){
          stats.ticks++;
          stats.depth+=Math.min(...field.map(p=>e.attackDirection('home')>0?p.x:rules.length-p.x));
          stats.press+=field.filter(p=>p.currentIntent.type==='press').length;
        }
      }
      return s;
    }
  };
}
export function metrics(s){
  return [[s.press,s.ticks],[s.depth,s.ticks],[s.distance,s.passes]].map(([v,n])=>n?(v/n).toFixed(2):'—');
}

import {Position} from './vendor/Position.mjs';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function lane(a,b,defenders,width){
 const d=distance(a,b);
 if(d<4||d>Math.min(24,width*.6)||Math.abs(a.y-b.y)<.4*d)return false;
 return !defenders.some(q=>{
   const t=((q.x-a.x)*(b.x-a.x)+(q.y-a.y)*(b.y-a.y))/(d*d);
   return t>.05&&t<1.1&&Math.hypot(q.x-a.x-t*(b.x-a.x),q.y-a.y-t*(b.y-a.y))<1.3;
 });
}
function forecast(p){
 const b=p.currentIntent.target;
 const t=Math.min(1,1.6/(distance(p,b)||1));
 return {x:p.x+t*(b.x-p.x),y:p.y+t*(b.y-p.y)};
}
// Called after intent selection, before movement. A committed pass is never redirected.
export function choose(e){
 const o=e.state.ball.owner;
 if(!o||e.state.phase!=='open_play'||o.currentIntent.type!=='dribble')return;
 const {width,length}=e.pitch;
 const mates=e.playersForSide(o.side).filter(p=>p!==o&&p.role!==Position.GK);
 const rivals=e.playersForSide(o.side==='home'?'away':'home').map(forecast);
 const a=forecast(o);
 if(mates.some(p=>lane(a,forecast(p),rivals,width)))return;
 let best;
 for(const p of mates){
   if(![Position.LCM,Position.CM,Position.RCM].includes(p.role)||distance(p,o)>Math.min(26,width*.7))continue;
   const step=Math.min(1.4,e.playerSpeed(p)*e.tickSeconds);
   for(let i=0;i<8;i++){
     const b={x:p.x+step*Math.cos(i*Math.PI/4),y:p.y+step*Math.sin(i*Math.PI/4)};
     if(b.x<1||b.x>length-1||b.y<1||b.y>width-1||!lane(a,b,rivals,width))continue;
     if(distance(b,p.target)>Math.min(13,width*.38)||mates.some(q=>q!==p&&distance(forecast(q),b)<3.5))continue;
     const space=Math.min(5,...rivals.map(q=>distance(q,b)));
     if(space<2)continue;
     const score=space-.2*distance(b,forecast(p))-.15*distance(b,p.target);
     if(!best||score>best.score)best={p,b,score};
   }
 }
 return best;
}
export function enable(e){
 const decide=e.decidePlayerIntents.bind(e);
 e.decidePlayerIntents=()=>{
   decide();
   const run=choose(e);
   if(run)run.p.currentIntent={...run.p.currentIntent,target:run.b};
 };
}

// One assignment per controlled open-play tick. No changes to tackle resolution.
export function shape(e){
 const o=e.state.ball.owner;
 if(!o||e.state.phase!=='open_play'){e.pressPair=null;return}
 const side=e.oppositeSide(o.side),dir=e.attackDirection(o.side);
 const {width}=e.pitch,mid=width/2,scale=Math.min(1,width/46);
 if(Math.abs(e.goalCenterAgainst(o.side).x-o.x)<e.pitch.boxDepth*.85){e.pressPair=null;return}
 const field=e.playersForSide(side).filter(p=>p.role!==Position.GK);
 const tactics=e.tactics(side),old=e.pressPair;
 const stable=old&&old.owner===o&&old.until>e.state.time&&distance(o,old.origin)<7*scale;
 const depth=p=>(p.x-o.x)*dir;
 const rank=p=>distance(p,o)+Math.max(0,-depth(p))*.35+
   .09*distance(p.target,o)-(stable&&p===old.lead?1.6*scale:0);
 const pool=field.filter(p=>distance(p,o)<e.pressDistance(p,o));
 const lead=pool.sort((a,b)=>rank(a)-rank(b))[0];
 if(!lead||field.length<2){e.pressPair=null;return}
 const retain=stable&&lead===old.lead;
 const inside=Math.sign(mid-o.y)||Math.sign(lead.y-o.y)*-1||1;
 const gap=scale*(5.8-tactics.press*.018);
 const pocket=e.clampPoint({x:o.x+dir*Math.min(gap,Math.abs(e.goalCenterAgainst(o.side).x-o.x)*.68),
   y:o.y+inside*Math.min(gap*.65,Math.abs(mid-o.y)+scale)});
 const cost=p=>distance(p,pocket)+.12*distance(p.target,pocket)+Math.max(0,-depth(p))*.6-
   (retain&&p===old.cover?1.5*scale:0);
 const cover=field.filter(p=>p!==lead).sort((a,b)=>cost(a)-cost(b))[0];
 e.pressPair={owner:o,lead,cover,origin:retain?old.origin:{x:o.x,y:o.y},until:retain?old.until:e.state.time+.75};
 lead.currentIntent=e.intentForOutOfPossession(lead,o,true);
 for(const p of field){
   if(p===lead)continue;
   if(p===cover&&distance(p,pocket)<19*scale){
     p.currentIntent={...p.currentIntent,type:'cover_passing_lane',target:pocket};
     continue;
   }
   // Preserve a close flank trap. Keep the far side anchored to its tactical lane.
   if(tactics.press>=70&&Math.abs(o.y-mid)>width*.3&&distance(p,o)<4*scale&&p!==cover){
     p.currentIntent=e.intentForOutOfPossession(p,o,true);continue;
   }
   const near=(o.y-mid)*(p.target.y-mid)>=0;
   const shift=(o.y-mid)*(near ? .24 : .10);
   const target=e.clampPoint({x:p.target.x+e.clamp(o.x-p.target.x,-8*scale,8*scale)*.3,
      y:p.target.y+shift});
   const base=p.currentIntent.target;
   p.currentIntent={...p.currentIntent,target:e.pointTowards(base,target,scale*(near?4:2))};
 }
 return e.pressPair;
}

export function place(e,scene,side='home',restart=false){
 const {length:L,width:W,boxDepth,goalKick,goalWidth}=e.pitch;
 const dir=e.attackDirection(side),at=(x,y)=>({x:dir>0?x:L-x,y:W/2+y});
 const us=e.playersForSide(side),them=e.playersAgainst(side);
 const keeper=['blocked','safe'].includes(scene);
 const o=keeper?us[0]:us.at(-1);
 if(keeper&&restart)e.prepareRestart('goal_kick',side,e.goalKickPosition(side),'goal_line');
 else {e.state.phase='open_play';e.state.restart=null}
 const set=(p,x,y)=>Object.assign(p,at(x,y),{actionCooldown:0});
 const rows=(p,i)=>set(p,L*(.32+.08*(i%3)),W*((i%5)-2)*.18+(i>=5?1:0));
 us.forEach(rows);them.forEach((p,i)=>set(p,L*(.59+.06*(i%3)),W*((i%5)-2)*.17+(i>=5?2:0)));
 set(us[0],goalKick,0);set(them[0],L-1,goalWidth+3);
 if(keeper){
   const short=boxDepth+4;
   us.slice(2).forEach((p,i)=>set(p,L*(.67+.035*(i%3)),W*((i%5)-2)*.18+(i>=5?2:0)));
   set(us[1],short,-W*.18);
   set(them[1],restart?boxDepth+1:goalKick+2.5,scene==='safe'?2:-1);
   set(them[2],short-.5,scene==='safe'?W*.25:-W*.18);
   set(them[3],L*.75,W*.25);
   set(us.at(-1),L*.49,W*.19);
 }else{
   set(o,L-(scene==='empty'?5:1),scene==='empty'?0:goalWidth/2+5);
   set(us[1],L-12,0);
   if(scene==='empty'){
     set(them[0],L-1,10);
     them.slice(1).forEach((p,i)=>set(p,L*.35+(i%3)*2,(i%5-2)*W*.17+(i>=5?2:0)));
   }
   if(scene==='cutback'){
     them.slice(1).forEach((p,i)=>set(p,L*.25+(i%3)*2,(i%5-2)*W*.17+(i>=5?2:0)));
     set(us[1],L-7,0);set(them[0],L-.5,goalWidth/2);
   }
 }
 Object.assign(e.state.ball,{x:o.x,y:o.y,velocity:{x:0,y:0},owner:o});
 e.state.activeBallAction=null;e.state.secondBall=null;
 e.registerTouch(o);
 return o;
}

// Evaluate outlets at release. Estimate time margin against opponents reaching the lane.
export function evaluate(e,o,restart=false){
 const keeper=o.role===Position.GK,dir=e.attackDirection(o.side),goal=e.goalCenterAgainst(o.side);
 const depth=Math.abs(goal.x-o.x),width=e.pitch.goalWidth,dy=goal.y-o.y;
 const angle=Math.atan2(dy+width/2,depth)-Math.atan2(dy-width/2,depth);
 const rivals=e.playersAgainst(o.side),limit=Math.min(22,e.pitch.length*.39);
 const excluded=e.offsideCandidateIds(o.side,o,restart?'goal_kick':undefined,o.id);
 const pressure=e.pressureAround(o),list=[];
 for(const p of e.playersForSide(o.side)){
   if(p===o||p.role===Position.GK||excluded.includes(p.id))continue;
   const d=distance(o,p),gain=(p.x-o.x)*dir;
   if(d<3||d>Math.min(65,e.pitch.length*.8)||gain< (keeper?1:-limit))continue;
   const long=keeper&&d>limit;
   if(!keeper&&(d>limit||Math.abs(goal.x-p.x)>depth+limit*.8))continue;
   const speed=restart?(long?34:24):keeper&&e.fixedKeeper?(long?30:16):e.passSpeed(e.passRoute(o,p),d);
   const arrival=d/speed;
   let margin=Infinity;
   for(const q of rivals){
     const t=Math.max(.08,Math.min(1,((q.x-o.x)*(p.x-o.x)+(q.y-o.y)*(p.y-o.y))/(d*d)));
     const run=Math.hypot(q.x-o.x-t*(p.x-o.x),q.y-o.y-t*(p.y-o.y));
     const pace=4+q.attributes.pace*.12;
     margin=Math.min(margin,(run-1)/pace-arrival*t,(distance(q,p)-1)/pace-arrival);
   }
   const safe=margin>.04+.06*pressure;
   const central=Math.abs(p.y-goal.y)<width*.6;
   const value=keeper?(long?52+Math.min(8,margin*5):safe?85:5):
     (safe?45:8)+(central&&e.cleanFinish(p)?30:0)-d*.4;
   list.push({kind:long?'long':keeper?'short':'pass',p,value,margin,arrival,
     why:(safe?'Açık yol':'Rakip erişimi')+' · '+arrival.toFixed(2)+' sn, fark '+margin.toFixed(2)+' sn'});
 }
 if(keeper){
   list.push({kind:'clear',value:32,why:'Hedefsiz uzaklaştırma, ikinci top riski'});
 }else{
   const clear=e.cleanFinish(o),degrees=Math.round(angle*180/Math.PI);
   let line=e.chain?shotPlan(e,o):null;
   if(e.windowFlow&&line&&line.margin<=0&&pressure<.55&&angle>.30&&depth<=Math.min(e.pitch.boxDepth,9)){
     const checked=shotPlan(e,o,true);
     if(checked.margin>0)line=checked;
   }
   const open=(line?line.margin>0:clear)&&angle>.30&&pressure<.55;
   list.push({kind:'shoot',windowPlan:e.windowFlow&&open?line:null,value:open?98:clear&&(!line||line.margin>-.15&&angle>.30)?48:12,why:degrees+'° · '+(clear?'açık':'dar veya kapalı')+' · baskı %'+Math.round(pressure*100)});
   list.push({kind:'dribble',value:30-12*pressure,why:'Top sürme · baskı %'+Math.round(pressure*100)});
 }
 return list.sort((a,b)=>b.value-a.value);
}
export function installChoices(e,modern=true,scene=''){
 const old=e.intentForBallOwner.bind(e),kick=e.executeGoalKick.bind(e);
 function legacy(fn){
   if(!scene||e.state.time>.25)return fn();
   const rng=e.random;let count=0;
   e.random=()=>count++===0?(scene==='blocked'?.01:.99):0;
   try{return fn()}finally{e.random=rng}
 }
 function record(o,list,kind,target,restart){
   const actual=list.find(x=>x.kind===kind&&x.p?.id===target);
   const alt=list.find(x=>x!==actual);
   e.review={time:e.state.time,side:o.side,kind,target,restart,pressure:e.pressureAround(o),
     why:modern?actual?.why+(o.role===Position.GK&&['long','clear'].includes(kind)?' · '+(list.some(c=>c.kind==='short')?'Kısa yol riskli':'Uygun kısa hedef yok'):''):restart?'Eski kısa seçim eşiği %55':'Eski olasılık kararı',
     alt:alt&&{kind:alt.kind,why:alt.why,target:alt.p?.id,value:alt.value},value:actual?.value,keeper:o.role===Position.GK,empty:o.role!==Position.GK&&e.cleanFinish(o)&&e.pressureAround(o)<.15};
 }
 e.intentForBallOwner=o=>{
   const keeper=o.role===Position.GK;
   if(e.fixedKeeper&&keeper&&modern){
     if(e.heldBy!==o||e.state.time-e.lastHeld>.26)e.controlStart=e.state.time;
     e.lastHeld=e.state.time;e.heldBy=o;
     if(o.actionCooldown>0&&e.state.ball.owner===o)return e.intent('hold',{x:o.x,y:o.y});
   }
   if(e.chain&&!keeper&&o===e.state.ball.owner&&(o.actionCooldown>0||distance(o,e.state.ball)>.95))return e.intent('hold',{x:o.x,y:o.y});
   if(o!==e.state.ball.owner||o.actionCooldown>0||e.state.activeBallAction||e.state.phase!=='open_play')return old(o);
   const goal=e.goalCenterAgainst(o.side),depth=Math.abs(goal.x-o.x);
   if(keeper?(depth<e.pitch.length*.6||e.pressureAround(o)<.45):depth>Math.min(e.pitch.boxDepth,9)){
     const intent=old(o);
     if(!e.chain||keeper||intent.type!=='shoot')return intent;
     const line=shotPlan(e,o);
     if(line.angle>.30&&line.margin>0)return intent;
     const outlet=evaluate(e,o).find(x=>x.kind==='pass'&&x.margin>.1&&x.value>32);
     if(!outlet)return intent;
     record(o,[outlet],outlet.kind,outlet.p.id,false);
     return e.intent('pass',{x:outlet.p.x,y:outlet.p.y},{targetPlayerId:outlet.p.id,urgency:.7});
   }
   const list=evaluate(e,o);
   if(keeper&&modern&&e.fixedKeeper)keeperPlan(e,o,list);
   const best=list[0];
   if(!keeper&&best.kind==='dribble'&&Math.abs(goal.y-o.y)<e.pitch.goalWidth/2){
     const option=old(o);
     if(!e.chain||option.type!=='shoot'||!list.some(x=>x.kind==='pass'&&x.margin>.1))return option;
   }
   if(!modern){
     const intent=legacy(()=>old(o));
     const p=e.playerById(intent.targetPlayerId);
     const kind=keeper&&p?(distance(p,o)>Math.min(22,e.pitch.length*.39)?'long':'short'):intent.type;
     record(o,list,kind,intent.targetPlayerId,false);
     return intent;
   }
   record(o,list,best.kind,best.p?.id,false);
   if(best.kind==='hold')return e.intent('hold',{x:o.x,y:o.y});
   if(best.kind==='dribble')return e.dribbleIntent(o);
   if(best.kind==='shoot'){
     const intent=e.intent('shoot',goal,{urgency:.9,duration:1});
     if(best.windowPlan)intent.windowPlan=best.windowPlan;
     return intent;
   }
   if(best.kind==='clear')return e.intent('clear',best.point??e.safeRestartTarget(o.side,o,e.pitch.length*.55));
   return {...e.intent('pass',{x:best.p.x,y:best.p.y},{targetPlayerId:best.p.id,urgency:.7}),distribution:best.kind};
 };
 e.executeGoalKick=()=>{
   const o=e.state.ball.owner||e.selectRestartTaker(e.state.restart);
   const list=evaluate(e,o,true),best=list[0];
   if(!modern){
     const event=legacy(kick);
     record(o,list,event.outcome==='long_kick'?'long':'short',event.secondaryPlayerId,true);
     return event;
   }
   record(o,list,best.kind,best.p?.id,true);
   const short=best.kind==='short';
   return e.playRestartPass('goal_kick',o,best.p,best.p||e.safeRestartTarget(o.side,o,e.pitch.length*.55),short?24:34,short?'short_build_up':'long_kick');
 };
}

// One control episode per keeper. Re-evaluate lanes during a short preparation window.
function keeperPlan(e,o,list){
 const nearest=Math.min(...e.playersAgainst(o.side).map(q=>distance(q,o)));
 const elapsed=e.state.time-e.controlStart;
 if(nearest>3.6&&elapsed<.5){
   list.unshift({kind:'hold',value:95,why:'Hazırlık · en yakın rakip '+nearest.toFixed(1)+' m'});
   return;
 }
 const L=e.pitch.length,W=e.pitch.width,dir=e.attackDirection(o.side);
 const target=e.safeRestartTarget(o.side,o,L*.58);
 const exits=[.1,.9,.5].map(y=>({...target,y:W*y}));
 // Clearance can go wide, but has no designated receiver.
 const space=b=>Math.min(...e.playersAgainst(o.side).map(q=>{
   const d=distance(o,b),t=Math.max(.08,Math.min(1,((q.x-o.x)*(b.x-o.x)+(q.y-o.y)*(b.y-o.y))/(d*d)));
   return Math.hypot(q.x-o.x-t*(b.x-o.x),q.y-o.y-t*(b.y-o.y))-t*d/30*5;
 }));
 const clear=list.find(c=>c.kind==='clear');
 clear.point=exits.sort((a,b)=>space(b)-space(a))[0];
 for(const c of list){
   if(c.kind==='long'&&((c.p.x-o.x)*dir<L*.23||c.margin<-.4))c.value=15;
 }
 list.sort((a,b)=>b.value-a.value);
}

// Track the bisector of the visible goal. Only set a movement target;
// the usual speed budget and swept shot contact still govern the outcome.
// Intersect the angle bisector from the ball with the keeper's depth plane.
export function keeperAxis(x,y,half,depth){
 const lo=y-half,hi=y+half,l=Math.hypot(x,lo),h=Math.hypot(x,hi);
 return y-(x-depth)*(lo*h+hi*l)/(x*(l+h));
}
function positionKeeper(e,stable){
 const {phase,ball,activeBallAction:a}=e.state;
 const pass=e.bisect&&a?.type==='pass';
 if(phase!=='open_play'||(!pass&&(a||!ball.owner)))return;
 const side=pass?a.teamSide:ball.owner.side;
 const defenders=e.playersAgainst(side);
 const k=defenders.find(p=>p.role===Position.GK);
 if(!k)return;
 const goal=e.goalCenterAgainst(side),dir=e.attackDirection(side);
 const half=e.pitch.goalWidth/2,dx=Math.max(.01,(goal.x-ball.x)*dir),dy=ball.y-goal.y;
 if(dx>e.pitch.boxDepth*1.55)return;
 const angle=(Math.atan2(dy-half,dx)+Math.atan2(dy+half,dx))/2;
 // Equivalent angle bisector from the two unit post vectors.
 const lo=dy-half,hi=dy+half;
 const l=Math.sqrt(dx*dx+lo*lo),h=Math.sqrt(dx*dx+hi*hi);
 const slope=stable?(lo*h+hi*l)/(dx*(l+h)):Math.tan(angle);
 const base=Math.min(e.pitch.keeper,dx*.5);
 let depth=base;
 if(dx>2*half&&dx<6*half&&Math.abs(dy)<dx*.65){
   const screened=defenders.some(p=>{
     const x=(goal.x-p.x)*dir;
     return p!==k&&x>0&&x<dx&&Math.abs(p.y-goal.y-dy*x/dx)<1+half*.3;
   });
   // Leave room for a response before a runner at 7 m/s reaches us.
   const advance=Math.min(dx*.62,e.pitch.keeper*1.2);
   if(!screened&&advance>base&&Math.hypot((goal.x-k.x)*dir-advance,k.y-goal.y-advance*slope)
       <e.playerSpeed(k)*Math.max(0,(dx-advance)/7-.15))depth=advance;
 }

 const edge=half*.78;
 k.currentIntent=e.intent('hold_shape',{x:goal.x-dir*depth,
   y:goal.y+Math.max(-edge,Math.min(edge,e.bisect?keeperAxis(dx,dy,half,depth):depth*slope))});
}

// Lab only. Compare three inside-post lanes before execution error.
function shotPlan(e,o,contactWindow=false){
 const goal=e.goalCenterAgainst(o.side),w=e.pitch.goalWidth;
 const range=distance(o,goal),speed=Math.min(27,14+range*.58);
 const dx=goal.x-o.x,dy=goal.y-o.y;
 const angle=Math.atan2(dy+w/2,Math.abs(dx))-Math.atan2(dy-w/2,Math.abs(dx));
 const rivals=e.playersAgainst(o.side);
 return [0,-.36,.36].map(f=>{
   const y=goal.y+w*f,v=y-o.y,l=Math.hypot(dx,v)||.01;
   let margin=2;
   for(const p of rivals){
     const t=((p.x-o.x)*dx+(p.y-o.y)*v)/(l*l);
     if(t<=0||t>1)continue;
     // Match keeperWindow's reaction delay without changing actual save physics.
     const delay=contactWindow && e.contactGeometry ? .22-.08*p.attributes.reflexes/20 : .05;
     const reach=p.role===Position.GK?.76+Math.min(.84,4.2*Math.max(0,t*l/speed-delay)):.8;
     margin=Math.min(margin,Math.hypot(p.x-o.x-t*dx,p.y-o.y-t*v)-reach);
   }
   return {aim:{x:goal.x,y},margin,score:margin-Math.abs(f)*.45,speed,range,angle};
 }).sort((a,b)=>b.score-a.score)[0];
}
// Resolve incoming momentum in the intended kick frame. The plant foot
// must brake backwards movement and compensate lateral ball travel.
export function strike(b,target,speed,m,tech,pressure){
 const dx=target.x-b.x,dy=target.y-b.y,l=Math.hypot(dx,dy)||1;
 const x=dx/l,y=dy/l,vx=m?.vx??0,vy=m?.vy??0;
 const reverse=Math.max(0,-vx*x-vy*y);
 const lateral=vy*x-vx*y;
 const incoming=b.velocity.y*x-b.velocity.x*y;
 const residual=(1-tech/20)*(1+pressure)/2;
 const lost=Math.hypot(reverse,lateral,incoming-lateral)*residual;
 const forward=Math.max(speed/2,speed-lost);
 const drift=incoming*residual;
 return {speed:forward,y:target.y+drift*l/forward*Math.sign(dx)};
}
// The engine already includes pressure and technique in the raw error.
// Only a settled touch can benefit from the short-range precision allowance.
export function executionSpread(range,pressure,gap,technique){
 const base=Math.min(1,.34+range/26+pressure*.3);
 const settled=Math.max(0,1-gap/.87)*(1-pressure)*technique/20;
 return 1-(1-base)*settled;
}
function traceFinish(e,integrated){
 const restarts=new WeakMap();
 if(integrated){
   const kick=e.playRestartShot.bind(e);
   e.playRestartShot=(type,taker,target,speed,outcome)=>{
     const event=kick(type,taker,target,speed,outcome),a=e.state.activeBallAction;
     const dx=Math.abs(target.x-a.origin.x),dy=target.y-a.origin.y,h=e.pitch.goalWidth/2;
     restarts.set(a,{aim:{...target},range:distance(a.origin,target),speed,
       angle:Math.atan2(dy+h,dx)-Math.atan2(dy-h,dx)});
     e.restartStrike=true;
     return event;
   };
 }
 const shoot=e.startShot.bind(e),resolve=e.detectShotOutcome.bind(e);
 e.startShot=o=>{
   const incoming=e.strike&&{...e.state.ball,velocity:{...e.state.ball.velocity}};
   const plan={...(o.currentIntent.windowPlan??shotPlan(e,o))},event=shoot(o),a=e.state.activeBallAction;
   const error=a.target.y-e.pitch.width/2;
   const spread=e.precision&&e.pitch.players===11
     ? executionSpread(plan.range,e.pressureAround(o),distance(o,a.origin),o.attributes.technique)
     : Math.min(1,.34+plan.range/26+e.pressureAround(o)*.3);
   a.target.y=plan.aim.y+error*spread;
   if(incoming){
     const hit=strike(incoming,a.target,plan.speed,e.strideMemory?.get(o),o.attributes.technique,e.pressureAround(o));
     a.target.y=hit.y;plan.speed=hit.speed;
   }
   if(e.arc){
     // Aim above the keeper's central reach on contested lanes. Keep close finishes low.
     const range=distance(o,a.target),speed=plan.speed;
     const aim=plan.margin<.35 && plan.range>e.pitch.goalWidth ? e.barHeight-.55 : 0;
     let vz=0,h=speed;
     if(aim)for(let i=0;i<5;i++){
       // Match the engine's discrete planar drag, including the fractional final tick.
       let left=range,step=h*e.tickSeconds,n=0;
       while(left>step&&n<60){left-=step;step*=.985;n++}
       const t=(n+left/step)*e.tickSeconds;
       vz=aim/t+4.905*t;
       if(vz>=speed){vz=0;h=speed;break}
       h=Math.sqrt(speed*speed-vz*vz);
     }
     a.vz=vz;plan.speed=h;
   }
   a.shotSpeed=plan.speed;
   e.state.ball.velocity=e.velocityTowards(e.carry?a.origin:o,a.target,plan.speed);
   a.plan=plan;
   return event;
 };
 e.detectShotOutcome=a=>{
   const plan=a.plan??restarts.get(a);
   if(!plan)return resolve(a);
   let contact;
   const from={x:a.previousX,y:a.previousY},b=e.state.ball;
   const dx=b.x-from.x,dy=b.y-from.y;
   const k=e.goalkeeperFor(e.oppositeSide(a.teamSide)),start=a.keeperStart??k;
   const age=a.flightSeconds||0;
   const events=resolve(a);
   const hit=events.find(v=>['save','miss','goal','blocked_shot'].includes(v.type));
   let point={x:from.x+dx,y:from.y+dy};
   if(hit?.type==='save'){
     // Same relative closest point as keeperWindow; observe only after a real save.
     const vx=dx-k.x+start.x,vy=dy-k.y+start.y;
     const t=Math.max(0,Math.min(1,(a.target.x-from.x)/dx,
       ((start.x-from.x)*vx+(start.y-from.y)*vy)/(vx*vx+vy*vy||1)));
     if(integrated)contact=t;
     point={x:from.x+t*dx,y:from.y+t*dy};
   }else if(hit?.type==='blocked_shot')point=hit.position;
   else if(hit)point=a.target;
   const arc=a.vz==null?{}:{vz:a.vz,age,dt:e.tickSeconds,fraction:a.blockTime??contact??(hit?Math.min(1,(a.target.x-from.x)/dx):1)};
   e.flight={...plan,...arc,...(integrated?{contact}:{}),from,point,target:a.target,result:hit?.type,spill:hit?.outcome==='goalkeeper_spill'};
   return events;
 };
}

// Experimental phase assignments only. The engine moves and resolves contacts.
function phasesFor(e,defence){
 const decide=e.decidePlayerIntents.bind(e);
 let last,until=0;
 e.decidePlayerIntents=()=>{
   decide();
   const {time,ball,phase}=e.state,o=ball.owner;
   e.flow=null;
   if(phase!=='open_play'){last=null;until=0;return}
   if(!o||e.state.activeBallAction)return;
   const {width:w,length:l}=e.pitch,dir=e.attackDirection(o.side),mid=w/2;
   const unit=Math.min(10,w*.22),depth=(dir>0?o.x:l-o.x)/l;
   const changed=last&&last.side!==o.side&&time-last.time<3;
   if(changed)until=time+1.75;
   last={time,side:o.side};
   const flow=e.flow={side:o.side,depth,roles:[],change:!!changed};
   const rivals=e.playersAgainst(o.side).filter(p=>p.role!==Position.GK).sort((a,b)=>distance(a,o)-distance(b,o));
   const own=e.playersForSide(o.side).filter(p=>p!==o&&p.role!==Position.GK);
   const target=(x,y)=>({x:Math.max(1,Math.min(l-1,o.x+dir*x)),y:Math.max(1,Math.min(w-1,y))});
   const move=(p,b)=>{p.currentIntent={...p.currentIntent,target:b}};
   if(o.role!==Position.GK&&depth<.62&&own.length>=3&&!['pass','shoot','clear'].includes(o.currentIntent.type)){
     const flank=o.y>mid?-1:1;
     const points=[target(-unit*.82,mid+(o.y-mid)*.35),target(unit*.65,o.y+flank*unit*.88),
       target(unit*1.52,Math.max(mid-w*.34,Math.min(mid+w*.34,o.y-flank*unit*1.25)))];
     for(const [i,b] of points.entries()){
       const p=own.sort((a,c)=>distance(a,b)-distance(c,b))[0];
       own.shift();flow.roles.push(p.id);
       if(lane(o,p,rivals,w)&&(i!==0||(p.x-o.x)*dir<0))continue;
       if(i===1&&!lane(o,b,rivals,w))continue;
       if(own.some(q=>distance(q,b)<unit*.38))continue;
       const t=Math.min(1,unit*.60/(distance(p,b)||1));
       move(p,{x:p.x+(b.x-p.x)*t,y:p.y+(b.y-p.y)*t});
     }
   }
   if(time>=until||o.role===Position.GK||depth>.79)return;
   const compact=rivals[1]&&distance(rivals[1],o)<unit*1.25&&distance(rivals[0],o)<unit*.8&&
     rivals.slice(2).some(p=>(p.x-o.x)*dir>1&&Math.abs(p.y-mid)<w*.31);
   if(!defence&&depth>.25&&rivals.length>=2){
     flow.reaction=compact?'press':'recover';
     if(compact)rivals[0].currentIntent=e.intent('press',target(.45,o.y));
     for(const p of rivals.slice(compact?1:0,3)){
       const x=Math.max(unit*.65,(p.x-o.x)*dir);
       p.currentIntent=e.intent('hold_shape',target(x,mid+(p.y-mid)*.67+(o.y-mid)*.16));
     }
   }
   if(o.actionCooldown>0||!['pass','dribble'].includes(o.currentIntent.type))return;
   const safe=evaluate(e,o).filter(c=>c.kind==='pass'&&c.margin>.05);
   const fast=safe.find(c=>(c.p.x-o.x)*dir>unit*.6);
   if(!fast&&o.currentIntent.type==='pass')return;
   const choice=fast??safe[0];
   if(!choice)return;
   flow.outlet=fast?'fast':'secure';
   o.currentIntent=e.intent('pass',{x:choice.p.x,y:choice.p.y},{targetPlayerId:choice.p.id,urgency:.8});
   e.review={time,side:o.side,kind:'pass',target:choice.p.id,why:choice.why};
 };
}

// Assign targets only during settled possession. Retain phase transitions and live pass runs.
function organise(e,defence){
 const decide=e.decidePlayerIntents.bind(e);
 let prior;
 e.decidePlayerIntents=()=>{
   decide();
   const f=e.flow,o=e.state.ball.owner;
   if(!f||!o||o.role===Position.GK||f.reaction||f.change||f.depth<.20||f.depth>.79){
     prior=null;return;
   }
   const {length:l,width:w,offside}=e.pitch,u=Math.min(10,w*.22),mid=w/2;
   const dir=e.attackDirection(o.side),x=p=>(p.x-o.x)*dir;
   const at=(d,y)=>({x:Math.max(1,Math.min(l-1,o.x+dir*d)),y:Math.max(1,Math.min(w-1,y))});
   const field=e.playersForSide(o.side).filter(p=>p!==o&&p.role!==Position.GK);
   const opp=e.playersAgainst(o.side),back=opp.filter(p=>p.role!==Position.GK);
   const plan=f.plan={},old=prior?.owner===o&&prior.end>e.state.time?prior.plan:{};
   const pick=(pool,key,score)=>pool.slice().sort((a,b)=>score(a)-score(b)+u*.45*((b.id===old[key])-(a.id===old[key])))[0];
   const move=(p,b)=>{p.currentIntent={...p.currentIntent,target:b}};
   if(!defence&&back.length>=3){
     const lead=pick(back,'lead',p=>distance(p,o)+Math.max(0,-x(p))*.24);
     const inside=at(.7*u,mid+(o.y-mid)*.59);
     const cover=pick(back.filter(p=>p!==lead),'cover',p=>distance(p,inside));
     plan.lead=lead.id;plan.cover=cover.id;
     if(distance(lead,o)<u*1.6)lead.currentIntent=e.intent('press',at(.45,o.y));
     cover.currentIntent=e.intent('hold_shape',inside);
     for(const p of back)if(p!==lead&&p!==cover){
       const b=p.target;
       const y=b.y+(o.y-mid)*(Math.abs(b.y-o.y)>w*.4?.10:.23);
       const goalSide=Math.max(.65*u,x(b));
       if(p.currentIntent.type!=='press'&&distance(p,o)>u*2.2){
         move(p,{x:p.currentIntent.target.x,y:.7*p.currentIntent.target.y+.3*y});continue;
       }
       p.currentIntent=e.intent('hold_shape',at(goalSide,y));
     }
   }
   if(field.length<3||['pass','shoot','clear'].includes(o.currentIntent.type))return;
   const flank=o.y>mid?-1:1;
   const limit=offside?Math.max(0,(l/2-o.x)*dir,opp.map(x).sort((a,b)=>b-a)[1]-.65):l;
   const pt=(d,y)=>at(Math.min(d,limit),y);
   function assign(key,b){
     const p=pick(field,key,q=>distance(q,b));
     field.splice(field.indexOf(p),1);plan[key]=p.id;
     if(distance(p,b)>1.65*u||lane(o,p,back,w)&&key!=='balance')return;
     if(!e.playersForSide(o.side).some(q=>q!==p&&distance(q,b)<.44*u))move(p,b);
   }
   assign('balance',pt(-u,mid+(o.y-mid)*.4));
   const support=[flank,-flank].map(s=>pt(.14*u,o.y+s*.94*u));
   assign('support',support.find(b=>lane(o,b,back,w))??support[0]);
   const slots=[flank,-flank].map(s=>pt(1.68*u,mid+s*.88*u));
   for(const b of slots){
     if(x(b)<.8*u||opp.some(q=>distance(q,b)<.37*u)||!lane(o,b,back,w))continue;
     const p=pick(field.filter(q=>x(q)<x(b)-.2&&distance(q,b)<2.6*u),'run',q=>distance(q,b));
     if(!p||e.playersForSide(o.side).some(q=>q!==p&&distance(q,b)<.36*u))continue;
     plan.run=p.id;move(p,b);field.splice(field.indexOf(p),1);break;
   }
   if(field.length)assign('wide',pt(.8*u,mid-flank*w*.36));
   // Separate crossing support paths without changing speed or a pass target.
   for(const p of e.playersForSide(o.side)){
     if(p===o||p.role===Position.GK||p.id===plan.run)continue;
     const q=e.playersForSide(o.side).find(q=>q!==p&&distance(forecast(p),forecast(q))<u*.36);
     if(q)move(p,pt(x(p),p.y+(p.y>q.y?1:-1)*u*.48));
   }
   prior={owner:o,plan,end:old===prior?.plan?prior.end:e.state.time+1.25};
 };
}

// Evaluate a runner from the preceding controlled tick, before the kick.
// Never move the receiver or bypass the engine's normal execution error.
function leadOption(e,o,p,v){
 if(!p||p===o||p.side!==o.side||o.role===Position.GK||e.state.ball.owner!==o||
    e.state.phase!=='open_play'||e.state.activeBallAction||o.actionCooldown>0||
    !['pass','dribble'].includes(o.currentIntent.type)||distance(o,e.state.ball)>.95||e.cleanFinish(o))return null;
 const dir=e.attackDirection(o.side),D=distance(o,p),speed=Math.hypot(v.x,v.y)/e.tickSeconds;
 if(v.x*dir<.42||speed>e.playerSpeed(p)+.3||(p.x-o.x)*dir<1||D<4||D>Math.min(26,e.pitch.width*.65)||
    e.offsideCandidateIds(o.side,o,undefined,o.id).includes(p.id))return null;
 const pressure=e.pressureAround(o);
 const radius=Math.min(9,e.pitch.width*.19);
 const close=distance(o,e.nearestOpponent(o.side,o))<radius*.4;
 if(close&&!e.releaseSafe)return null;
 const pace=e.passSpeed('through_ball',D);
 let t=D/pace,point;
 for(let i=0;i<4;i++){
   const steps=Math.min(t,1.25)/e.tickSeconds;
   point={x:p.x+v.x*steps,y:p.y+v.y*steps};
   t=distance(o,point)/pace;
 }
 if((point.x-p.x)*dir<.75||point.x<1||point.x>e.pitch.length-1||point.y<1||point.y>e.pitch.width-1)return null;
 const dx=point.x-o.x,dy=point.y-o.y;
 if(close&&!e.releaseSafe(o,point,pace,radius*.4))return null;
 let margin=Infinity;
 for(const q of e.playersAgainst(o.side)){
   const speed=Math.max(3,e.playerSpeed(q));
   const f=Math.max(0,Math.min(1,((q.x-o.x)*dx+(q.y-o.y)*dy)/(dx*dx+dy*dy)));
   const gap=Math.hypot(q.x-o.x-f*dx,q.y-o.y-f*dy);
   const reaction=.15;
   if(gap<1)return null;
   margin=Math.min(margin,reaction+(gap-1)/speed-f*t,reaction+(distance(q,point)-1.25)/speed-t);
 }
 if(margin<.02+.12*pressure)return null;
 return {point,margin,t};
}
function throughExperiment(e,enabled,compare){
 const decide=e.decidePlayerIntents.bind(e),route=e.passRoute.bind(e),target=e.passTargetPoint.bind(e);
 let history,chosen;
 e.leadOption=(o,p,v)=>leadOption(e,o,p,v);
 e.decidePlayerIntents=()=>{
   chosen=null;decide();
   const o=e.state.ball.owner,f=e.flow;
   if(!o||!f||f.change||f.reaction||f.outlet){history=null;return}
   const team=e.playersForSide(o.side).filter(q=>q!==o&&q.role!==Position.GK);
   const last=history;
   history={owner:o,points:new Map(team.map(q=>[q.id,{x:q.x,y:q.y}]))};
   if(last?.owner!==o)return;
   const options=[];
   for(const q of team){
     const b=last.points.get(q.id);
     if(!b)continue;
     const v={x:q.x-b.x,y:q.y-b.y},aim=q.currentIntent.target;
     if(v.x*e.attackDirection(o.side)<.42||v.x*(aim.x-q.x)+v.y*(aim.y-q.y)<=0)continue;
     const option=e.leadOption(o,q,v);
     (f.windows??=[]).push({id:q.id,open:!!option});
     if(option&&(!e.identity||readsRun(o.attributes,distance(o,q)/e.pitch.width,option.margin)))options.push({p:q,option});
   }
   if(!options.length||!enabled)return;
   const {p,option}=options.sort((a,b)=>b.option.margin-a.option.margin)[0];
   if(o.currentIntent.type==='pass'&&o.currentIntent.targetPlayerId!==p.id){
     const other=e.playerById(o.currentIntent.targetPlayerId);
     if(other&&((other.x-p.x)*e.attackDirection(o.side)>0||e.pressureAround(o)>.25))return;
   }
   if(compare){
     const d=e.attackDirection(o.side),rivals=e.playersAgainst(o.side);
     const line=rivals.map(q=>q.x*d).sort((a,b)=>b-a)[1];
     const depth=option.point.x*d;
     // Keep a run behind the line or one that carries past a nearby marker.
     const escapes=rivals.some(q=>q.x*d>=p.x*d&&q.x*d<depth&&distance(p,q)<4);
     if(depth<=line&&!escapes){
       const safe=q=>q&&q!==o&&q.role!==Position.GK&&q.x*d<=line&&
         lane(o,q,rivals,e.pitch.width)&&distance(q,e.nearestOpponent(o.side,q))>2&&
         rivals.every(r=>e.passWindow({origin:o,target:q,passSpeed:e.passSpeed('lateral_support',distance(o,q))},r).margin<0);
       const other=o.currentIntent.type==='pass'?e.playerById(o.currentIntent.targetPlayerId):null;
       if(safe(other)&&(p.x-other.x)*d<=2)return;
       if(safe(p)){
         o.currentIntent=e.intent('pass',{x:p.x,y:p.y},{targetPlayerId:p.id,urgency:.7});
         f.linkPass=p.id;
         return;
       }
     }
   }
   chosen={o,p,...option};
   o.currentIntent=e.intent('pass',option.point,{targetPlayerId:p.id,urgency:.8});
   f.through=p.id;
   e.review={time:e.state.time,side:o.side,kind:'pass',target:p.id,why:'Ara pas · '+option.t.toFixed(2)+' sn'};
 };
 if(!enabled)return;
 e.passRoute=(o,p,...args)=>chosen&&chosen.o===o&&chosen.p===p?'through_ball':route(o,p,...args);
 e.passTargetPoint=(o,p,...args)=>chosen&&chosen.o===o&&chosen.p===p?chosen.point:target(o,p,...args);
}

// Outside the front edge only. Keep launch, scatter, deflection and save resolution in traceFinish.
function rangeChoice(e,o,settled){
 const goal=e.goalCenterAgainst(o.side),box=e.pitch.boxDepth;
 if(Math.abs(goal.x-o.x)<=box||o.role===Position.GK||e.state.phase!=='open_play'||e.state.ball.owner!==o||e.state.activeBallAction)return null;
 const plan=shotPlan(e,o),skill=o.attributes.longShots;
 const skip=why=>({kind:'dribble',why});
 if(o.actionCooldown>0||!settled||distance(e.state.ball,o)>.7)return skip('Kontrol bekle');
 if(plan.range>box*(1.24+.021*skill)||plan.angle<.255)return skip('Mesafe veya açı');
 const nearest=distance(o,e.nearestOpponent(o.side,o));
 const pass=evaluate(e,o).find(c=>c.kind==='pass'&&c.margin>.07&&distance(c.p,goal)<plan.range*.75);
 if(pass)return {kind:'pass',p:pass.p,why:'Daha açık pas'};
 if(nearest<Math.min(3.4,box*.36))return skip('Yakın baskı');
 // A reachable corner is still a shot option; a defender in the lane is a block risk.
 const dx=plan.aim.x-o.x,dy=plan.aim.y-o.y;
 if(e.playersAgainst(o.side).some(q=>{
   const t=((q.x-o.x)*dx+(q.y-o.y)*dy)/(dx*dx+dy*dy);
   const close=Math.max(0,t*plan.range/plan.speed-.2)*e.playerSpeed(q);
   return t>0&&t<=1&&Math.hypot(q.x-o.x-t*dx,q.y-o.y-t*dy)<(q.role===Position.GK?.72:.9+close);
 }))return skip('Kapalı hat');
 const forward=e.attackDirection(o.side);
 const path=e.playersAgainst(o.side).some(p=>(p.x-o.x)*forward>0&&distance(p,o)<box*.63&&Math.abs(p.y-o.y)<2.5);
 if(skill<11||(!path&&plan.range>box+3.2)||(!path&&skill<13))return skip('İlerleme alanı');
 return {kind:'shoot',why:'Açık vuruş hattı'};
}
function rangeExperiment(e){
 const decide=e.decidePlayerIntents.bind(e);
 let last;
 e.rangeChoice=(p,ready)=>rangeChoice(e,p,ready);
 e.decidePlayerIntents=()=>{
   decide();
   const o=e.state.ball.owner,f=e.flow;
   const stable=last&&o===last.p&&distance(o,last)<1.65;
   const settled=stable&&(last.stable||e.pitch.boxDepth/25<=e.tickSeconds);
   last=o&&f?{p:o,x:o.x,y:o.y,stable}:null;
   if(!o||!f||f.through||f.outlet||!['dribble','shoot'].includes(o.currentIntent.type))return;
   const c=e.rangeChoice(o,settled);
   if(!c)return;
   if(c.kind==='shoot')o.currentIntent=e.intent('shoot',e.goalCenterAgainst(o.side),{urgency:.9,duration:1});
   else if(c.kind==='pass')o.currentIntent=e.intent('pass',{x:c.p.x,y:c.p.y},{targetPlayerId:c.p.id,urgency:.7});
   else if(o.currentIntent.type==='shoot')o.currentIntent=e.dribbleIntent(o);
   else return;
   f.range={kind:c.kind,why:c.why,id:o.id};
   e.review={time:e.state.time,side:o.side,kind:c.kind,why:c.why,target:c.p?.id};
 };
}

// Limit only the next movement step. Leave decision targets and ball resolution intact.
// Assign a short recovery shape only after the carrier has passed the tackler.
export function handoff(e,d,o){
 const roles=new Map(),g=e.goalCenterAgainst(o.side),sign=Math.sign(g.x-o.x);
 if((d.x-o.x)*sign>0)return roles;
 const v=e.state.ball.velocity,dt=Math.min(.25,1/(Math.hypot(v.x,v.y)||1));
 const b=e.clampPoint({x:o.x+dt*v.x,y:o.y+dt*v.y});
 const point=(p,f)=>e.clampPoint({x:p.x+(g.x-p.x)*f,y:p.y+(g.y-p.y)*f});
 const lane=point(b,Math.min(.55,Math.min(4,e.pitch.boxDepth*.35)/(distance(b,g)||1)));
 const pool=e.playersAgainst(o.side).filter(p=>p!==d&&p.role!==0);
 const nearest=t=>pool.filter(p=>!roles.has(p)).sort((a,b)=>distance(a,t)/e.playerSpeed(a)-distance(b,t)/e.playerSpeed(b))[0];
 const cover=nearest(lane);
 const flank=Math.sign(d.y-o.y)||Math.sign(o.y-(cover?.y??o.y))||1;
 roles.set(d,e.clampPoint({x:lane.x,y:lane.y+flank*1.5}));
 if(!cover)return roles;
 roles.set(cover,lane);
 const target=e.state.players.filter(p=>p.side===o.side&&p!==o&&p.role!==0&&distance(p,b)>3)
   .sort((a,b)=>distance(a,g)-distance(b,g))[0];
 if(target){
   const mark=point(target,Math.min(.35,2/(distance(target,g)||1))),q=nearest(mark);
   if(q&&distance(mark,lane)>2&&distance(q,mark)<e.playerSpeed(q)*1.5)roles.set(q,mark);
 }
 return roles;
}

// Keep the highest runner and deepest outlet. Free one spare receiver.
export function spread(e,o,roles){
 const dir=e.attackDirection(o.side),w=e.pitch.width,opp=e.playersAgainst(o.side);
 const mates=e.state.players.filter(p=>p!==o&&p.side===o.side&&p.role!==0&&distance(p,o)<Math.min(24,w*.6)).sort((a,b)=>dir*(b.x-a.x));
 if(mates.length<3||mates.filter(p=>lane(o,p,opp,w)).length>=2)return;
 const spare=mates.slice(1,-1).filter(p=>!lane(o,p,opp,w)).sort((a,b)=>distance(o,a)-distance(o,b))[0];
 if(!spare)return;
 const step=Math.min(7,e.playerSpeed(spare)),front=mates[0];
 let best=Infinity,target;
 for(const side of [-1,1])for(const advance of [.5,-.5]){
   const t=e.clampPoint({x:o.x+dir*advance*step,y:o.y+side*step*.8});
   const travel=distance(t,spare);
   if(travel>step||!lane(o,t,opp,w)||mates.some(p=>p!==spare&&distance(p,t)<3))continue;
   const cost=travel+Math.max(0,step-distance(front,t));
   if(cost<best){best=cost;target=t}
 }
 if(target)roles.set(spare,target);
}

// Read only the travelling ball, never a future reception event.
export function earlyRun(e,a,prev){
 if(a?.type!=='pass'||!a.targetPlayer)return;
 const r=a.targetPlayer,q=a.target,b=e.state.ball,dt=e.tickSeconds,t=a.estimatedArrivalTime-e.state.time;
 if(!(t>0)||distance(q,r)>e.playerSpeed(r)*t+.87)return;
 const opp=e.playersAgainst(r.side),w=e.pitch.width,dir=e.attackDirection(r.side);
 for(let j=1;j*dt<=t;j++){
   const f=dt*(1-.9**j)/.1,z={x:b.x+b.velocity.x*f,y:b.y+b.velocity.y*f};
   if(opp.some(p=>distance(p,z)<.87+e.playerSpeed(p)*Math.max(0,j*dt-dt)&&distance(p,z)<distance(r,z)))return;
 }
 const line=e.pitch.offside===false?Infinity:e.offsideLineProgress(r.side,r);
 const ok=g=>g.x*dir<=Math.max(q.x*dir,line)&&lane(q,g,opp,w);
 if(prev?.a===a&&ok(prev.goal))return prev;
 const mates=e.state.players.filter(p=>p!==r&&p!==a.from&&p.side===r.side&&p.role!==0);
 if(mates.some(p=>lane(q,p,opp,w)))return;
 let best;
 for(const p of mates){
   const reach=e.playerSpeed(p)*(t+dt);
   if(distance(p,q)>reach+8)continue;
   for(const dy of [-1,1])for(const dx of [1,-1]){
     const goal=e.clampPoint({x:q.x+dx*dir*3,y:q.y+dy*4}),d=distance(p,goal);
     if(d>reach||!ok(goal)||mates.some(m=>m!==p&&distance(m,goal)<3))continue;
     if(!best||d<best.d)best={a,p,goal,d};
   }
 }
 return best;
}
// Carry one off-ball plan across the reception. Never override a kick or chase.
export function attackUnit(e,a,prev){
 const {ball,time,players}=e.state;
 const flight=a?.type==='pass',r=flight?a.targetPlayer:ball.owner;
 if(!r||r.role===0||(!flight&&(a||prev?.r!==r||time>prev.until)))return;
 const q=flight?a.target:r,dir=e.attackDirection(r.side),opp=e.playersAgainst(r.side);
 const t=flight?a.estimatedArrivalTime-time:0,dt=e.tickSeconds;
 if(flight){
   if(!(t>0)||distance(q,r)>e.playerSpeed(r)*t+.87)return;
   for(let j=1;j*dt<=t;j++){
     const f=dt*(1-.9**j)/.1,z={x:ball.x+ball.velocity.x*f,y:ball.y+ball.velocity.y*f};
     if(opp.some(p=>distance(p,z)<.87+e.playerSpeed(p)*(j-1)*dt&&distance(p,z)<distance(r,z)))return;
   }
 }
 const w=e.pitch.width,u=Math.min(9,w/4),line=e.pitch.offside?Math.max(q.x*dir,e.offsideLineProgress(r.side,r)):Infinity;
 const open=g=>g.x*dir<=line&&lane(q,g,opp,w);
 if(prev?.r===r&&(!flight||a===prev.a)&&distance(prev.q,q)<u/2&&[...prev.roles.values()].every(open))return prev;
 if(!flight)return;
 const team=players.filter(p=>p.side===r.side&&p!==r&&p.role!==0&&distance(p,q)<u*2.5)
   .sort((p,b)=>dir*(p.x-b.x));
 if(team.length<3||team.some(p=>open(p)&&(p.x-q.x)*dir>u/2))return;
 const safety=team.shift(),runner=team.at(-1),roles=new Map();
 const pressure=opp.some(p=>distance(p,q)<.87+e.playerSpeed(p)*t);
 const mode=pressure?'escape':(q.x-a.from.x)*dir>u?'transition':'build';
 const flank=Math.sign(runner.y-q.y)||1;
 function assign(p,x,y){
   const g=e.clampPoint({x:dir*Math.min(line,q.x*dir+x*u),y:q.y+y*u});
   if(open(g)&&distance(p,g)<=e.playerSpeed(p)*(t+.75)&&distance(safety,g)>3&&
      !team.some(m=>m!==p&&distance(roles.get(m)??m,g)<3))roles.set(p,g);
 }
 if(runner!==a.from)assign(runner,mode==='transition'?1.3:.85,flank*.7);
 const support=team.slice(0,-1).sort((p,b)=>distance(p,q)-distance(b,q))[0];
 if(!open(support))assign(support,pressure?-.45:.25,-flank);
 if(roles.size)return {roles,r,a,mode,q:{x:q.x,y:q.y},until:time+t+.75};
}
// Spare behind the ball screens the inside return lane between the two lines.
export function restCover(e,a,unit){
 const r=a?a.type==='pass'&&a.targetPlayer:e.state.ball.owner;
 if(!r||r.role===0)return;
 const q=a?.target??r,dir=e.attackDirection(r.side),mid=e.pitch.width/2;
 const depth=p=>(q.x-p.x)*dir;
 const back=e.state.players.filter(p=>p.side===r.side&&p!==r&&p!==a?.from&&p.role!==0&&depth(p)>0&&!unit?.roles.has(p))
   .sort((p,b)=>depth(b)-depth(p));
 const danger=e.playersAgainst(r.side).filter(p=>p.role!==0&&depth(p)>0)
   .sort((p,b)=>depth(b)-depth(p));
 // Keep a marker per high outlet and a spare, without pulling support out of a compact line.
 if(!danger.length||back.length<3)return;
 const markers=Math.max(2,danger.filter(p=>depth(p)>=depth(back[1])-e.playerSpeed(back[1])).length);
 if(markers>=back.length)return;
 const line=back[markers-1],gap=depth(line);
 if(gap<2*e.playerSpeed(line))return;
 const goal=e.clampPoint({x:q.x-dir*gap*.6,y:mid+(q.y-mid)*.35});
 const options=back.slice(markers).filter(p=>distance(p,q)>e.playerSpeed(p)&&distance(p,goal)<2*e.playerSpeed(p));
 const p=options.sort((x,y)=>distance(x,goal)/e.playerSpeed(x)-distance(y,goal)/e.playerSpeed(y))[0];
 if(p)return {p,goal};
}
function rhythmLayer(e,style){
 let unit;
 let early;
 let recovery;
 const contact=e.resolveStandingContact.bind(e);
 e.resolveStandingContact=(d,o,event)=>{
   const events=contact(d,o,event);
   if(e.handoff&&event.outcome==='miss')recovery={o,until:e.state.time+d.actionCooldown+.25,roles:handoff(e,d,o)};
   if(e.spacing&&event.outcome==="miss"&&recovery.roles.size)spread(e,o,recovery.roles);
   return events;
 };
 const original=style.startsWith('first-');style=style.replace(/^first-/,'');
 const memory=new Map(),advance=e.movePlayersAndBall.bind(e),dt=e.tickSeconds;
 if(e.strike)e.strideMemory=memory;
 e.movePlayersAndBall=()=>{
   const {phase,players,ball,time,activeBallAction}=e.state;
   if(recovery&&(phase!=='open_play'||ball.owner!==recovery.o||activeBallAction||time>recovery.until))recovery=null;
   if(phase!=='open_play'){memory.clear();return advance()}
   const restore=[];
   if(e.unit)unit=attackUnit(e,activeBallAction,unit);
   const spare=e.balance&&restCover(e,activeBallAction,unit);
   if(e.early)early=earlyRun(e,activeBallAction,early);
   const run=e.context?contextRun(e,memory):null;
   if(e.context)e.run=run;
   for(const p of players){
     if(p.role===Position.GK)continue;
     const i=p.currentIntent,prev=memory.get(p),o=ball.owner;
     let goal=i.target,purpose=i.type;
     const striker=p.role===Position.ST&&p.side==='home';
     if(run&&p===run.p){goal=run.goal;purpose=run.kind}
     else if(run&&p===run.marker){goal=run.cover;purpose='track_runner'}
     else if(!e.context&&striker&&o&&o!==p&&o.side===p.side&&!activeBallAction){
       const dir=e.attackDirection(o.side),u=Math.min(10,e.pitch.width*.22);
       const line=e.offsideLineProgress(o.side,o);
       const y=o.y+(p.y>=o.y?1:-1)*u*.75;
       const x=(p.preference??style)==='link'?o.x*dir+.45*u:Math.min(line-.45,o.x*dir+2*u);
       const b=e.clampPoint({x:x*dir,y});
       if(!e.playersAgainst(o.side).some(q=>distance(q,b)<1.4)){
         goal=b;purpose=p.preference??style;
       }
     }
     // Arrival urgency only for an existing lateral outlet, never change a pass target.
     const support=!original&&o&&p!==o&&o.side===p.side&&!activeBallAction&&
       distance(p,goal)>1.2&&distance(o,goal)>=4&&distance(o,goal)<=Math.min(24,e.pitch.width*.6)&&
       Math.abs(goal.y-o.y)>=.4*distance(o,goal);
     if(e.flow?.unit&&o&&p!==o&&p.side===o.side&&!activeBallAction){
       const near=players.find(q=>q!==p&&q.side===p.side&&distance(p,q)<2.6);
       if(near&&distance(goal,near)<3){
         const d=distance(p,near)||1;
         goal=e.clampPoint({x:near.x+3*(p.x-near.x)/d,y:near.y+3*(p.y-near.y)/d});
       }
     }
     const assignment=spare?.p===p?spare.goal:unit?.roles.get(p)??(early?.p===p?early.goal:recovery?.roles.get(p));
     if(assignment&&distance(p,ball)>.87){goal=assignment;purpose='handoff'}
     const urgent=purpose==='handoff'||support||p===o||activeBallAction?.targetPlayer===p||purpose==='press';
     const keep=prev&&!urgent&&prev.owner===o&&prev.purpose===purpose&&time<prev.until&&distance(goal,prev.goal)<2&&distance(p,prev.goal)>.6;
     if(keep)goal=prev.goal;
     const d=distance(p,goal),cap=e.playerSpeed(p);
     const burst=urgent||purpose==='deep'||d>6;
     const pace=burst?cap:Math.min(cap,2.6);
     const speed=!urgent&&d<.45?0:Math.min(pace,d/dt,Math.sqrt(12*d));
     const dx=(goal.x-p.x)*speed/(d||1),dy=(goal.y-p.y)*speed/(d||1);
     const vx=prev?.vx??0,vy=prev?.vy??0;
     const rate=e.identity?stride(p.attributes,vx,vy,dx,dy):1;
     const k=Math.min(1,rate*(urgent?10:7)*dt/(Math.hypot(dx-vx,dy-vy)||1));
     const next=e.clampPoint({x:p.x+dt*(vx+k*(dx-vx)),y:p.y+dt*(vy+k*(dy-vy))});
     if(striker&&prev?.purpose!==purpose)e.trace={time,purpose,reason:prev?.owner!==o?'Top el değiştirdi':purpose===style?'Takım arkadaşında top':'Görev veya boşluk değişti'};
     restore.push([p,i,p.x,p.y]);
     memory.set(p,{goal,purpose,owner:o,until:keep?prev.until:time+.5});
     p.currentIntent={...i,target:next};
   }
   // Retain tangential movement; remove only the closing displacement
   // that would take both bodies through the same contact plane.
   const carrier=ball.owner;
   if(e.bodySpace&&carrier&&carrier.role!==Position.GK&&!activeBallAction){
     for(const [p] of restore){
       if(p.side===carrier.side||p.currentIntent.type!=='press')continue;
       const d=distance(carrier,p);
       if(!d||d>.50+dt*(e.playerSpeed(carrier)+e.playerSpeed(p)))continue;
       const nx=(p.x-carrier.x)/d,ny=(p.y-carrier.y)/d;
       const a=carrier.currentIntent.target,b=p.currentIntent.target;
       const ca=Math.max(0,(a.x-carrier.x)*nx+(a.y-carrier.y)*ny);
       const cb=Math.max(0,(p.x-b.x)*nx+(p.y-b.y)*ny);
       const excess=Math.min(d,.50)-((b.x-a.x)*nx+(b.y-a.y)*ny);
       if(excess<=0||ca+cb===0)continue;
       const k=Math.min(1,excess/(ca+cb));
       carrier.currentIntent.target=e.clampPoint({x:a.x-k*ca*nx,y:a.y-k*ca*ny});
       p.currentIntent.target=e.clampPoint({x:b.x+k*cb*nx,y:b.y+k*cb*ny});
     }
   }
   try{return advance()}finally{
     for(const [p,i,x,y] of restore){
       p.currentIntent=i;Object.assign(memory.get(p),{vx:(p.x-x)/dt,vy:(p.y-y)/dt});
     }
   }
 };
}

// Refine existing phase roles after decisions, without redirecting a committed ball.
function refineShape(e,boxShape){
 const decide=e.decidePlayerIntents.bind(e);
 let memory;
 e.decidePlayerIntents=()=>{
   decide();
   const f=e.flow,o=e.state.ball.owner;
   if(!f||!o||o.role===Position.GK){memory=null;return}
   const w=e.pitch.width,mid=w/2,u=Math.min(10,w*.24),dir=e.attackDirection(o.side);
   const attack=e.playersForSide(o.side).filter(p=>p!==o&&p.role!==Position.GK);
   const rivals=e.playersAgainst(o.side),back=rivals.filter(p=>p.role!==Position.GK);
   if(attack.length<3||back.length<3)return;
   const old=memory?.side===o.side&&memory.end>e.state.time?memory:null;
   const roles={},at=(x,y)=>e.clampPoint({x:o.x+x*dir,y}),depth=p=>(p.x-o.x)*dir;
   function take(pool,key,cost){
     const rank=p=>cost(p)-(old?.roles[key]===p.id?u*.65:0);
     pool.sort((a,b)=>rank(a)-rank(b));
     const p=pool.shift();roles[key]=p.id;return p;
   }
   const guard=take(attack,'guard',p=>depth(p)+Math.abs(p.y-mid)*.3);
   const run=take(attack,'run',p=>-depth(p)-(p.role===Position.ST?u:0));
   const support=take(attack,'support',p=>distance(o,p)-(lane(o,p,rivals,w)?u:0));
   const unit=f.unit={attack:{...roles}};
   const move=(p,target)=>{p.currentIntent={...p.currentIntent,target}};
   if(!['shoot','pass','clear'].includes(o.currentIntent.type)){
     const limit=(e.offsideLineProgress(o.side,o)-o.x*dir)-.5;
     const points=[];
     for(const sign of [-1,1])for(const d of [-.52,.3,.86]){
       const b=at(Math.min(limit,d*u),o.y+sign*u);
       if(lane(o,b,rivals,w)&&!e.playersForSide(o.side).some(q=>q!==support&&distance(q,b)<.4*u))points.push(b);
     }
     const b=points.sort((a,b)=>distance(a,support)-distance(b,support))[0];
     if(b&&!lane(o,support,rivals,w))move(support,b);
     else if(lane(o,support,rivals,w)&&!lane(o,support.currentIntent.target,rivals,w))move(support,{x:support.x,y:support.y});
     if(depth(guard)>-.45*u)move(guard,at(-u,mid+.42*(o.y-mid)));
     if(depth(run)<.5*u&&limit>.5*u)move(run,at(Math.min(limit,1.4*u),mid+(support.y>mid?-1:1)*u*.7));
   }
   const press=e.tactics(back[0].side).press/100;
   const lead=take(back,'lead',p=>distance(p,o)+Math.max(0,-depth(p))*.25);
   const safety=take(back,'safety',p=>-depth(p)+Math.abs(p.y-mid)*.5);
   const inside=at(.72*u,mid+.5*(o.y-mid));
   const cover=take(back,'cover',p=>distance(p,inside)+distance(p,o)*.85);
   back.push(safety);
   const secure=back.some(p=>depth(p)>1&&Math.abs(p.y-mid)<w*.34);
   const push=secure&&distance(o,lead)<u*(.65+press+(old?.push?.22:0))&&distance(o,cover)<u*(1.15+press)&&
     (f.depth>.61-.55*press||distance(o,lead)<2);
   unit.lead=push?lead.id:null;unit.cover=cover.id;
   unit.reason=push?'Yakın destek var':secure?'Blok mesafesi':'Emniyet eksik';
   lead.currentIntent=e.intent(push?'press':'hold_shape',push?at(.45,o.y):at(u*.30,mid+(o.y-mid)*.9));
   cover.currentIntent=e.intent('hold_shape',push?inside:at(u,mid+.3*(o.y-mid)));
   for(const p of back)if(depth(p)<u*.6||p.currentIntent.type==='press')
     p.currentIntent=e.intent('hold_shape',at(Math.max(u*1.25,depth(p.target)),mid+.88*(p.target.y-mid)+.09*(o.y-mid)));
   if(!push&&distance(lead.currentIntent.target,cover.currentIntent.target)<u*.6)
     move(cover,at(1.05*u,mid+(o.y>mid?-1:1)*.36*u));
   // Fixed retreat offsets can send the entire line past the goal.
   // Keep cover between the carrier and goal; retain each player's lateral job.
   if(boxShape){
     const goal=e.goalCenterAgainst(o.side),left=(goal.x-o.x)*dir;
     if(left<e.pitch.boxDepth){
       for(const p of [cover,...back]){
         const target=p.currentIntent.target;
         const reserve=Math.max(e.pitch.goalWidth/2,left*(p===cover?.65:.4));
         if((goal.x-target.x)*dir<reserve)move(p,{x:goal.x-dir*reserve,y:target.y});
       }
     }
   }
   memory={side:o.side,roles,push,end:old?.end??e.state.time+1};
 };
}

export function duel(frame){
 const event=frame.events.find(v=>v.type==='tackle')??frame.events.find(v=>v.type==='challenge');
 return event?{actor:event.playerId,point:event.position,won:event.type==='tackle'&&frame.ball.ownerId===event.playerId}:null;
}

// Lab-only planar model. Velocity is a proxy for facing, not a body angle.
function journeyLayer(e,useWindow){
 const advance=e.movePlayersAndBall.bind(e),start=e.startPass.bind(e);
 const chance=e.interceptionChance.bind(e),lead=e.leadOption;
 const touch=e.resolveFirstTouch.bind(e);
 let receiving=false,ballStart;
 e.resolveFirstTouch=a=>{
   receiving=true;
   try{return touch(a)}finally{receiving=false}
 };
 const velocity=new Map(),release=new WeakMap();
 e.passWindow=(a,p,v=velocity.get(p)??{x:0,y:0})=>{
   const x=a.target.x-a.origin.x,y=a.target.y-a.origin.y,L=Math.hypot(x,y)||.001;
   const f=Math.max(0,Math.min(1,((p.x-a.origin.x)*x+(p.y-a.origin.y)*y)/(L*L)));
   const dx=a.origin.x+x*f-p.x,dy=a.origin.y+y*f-p.y,gap=Math.hypot(dx,dy);
   const approach=(v.x*dx+v.y*dy)/(gap||1);
   const delay=.12+Math.max(-.09,Math.min(.26,-approach*.065));
   const eta=f*L/a.passSpeed;
   return {eta,margin:eta-(gap<=.65?0:delay+(gap-.65)/Math.max(3,e.playerSpeed(p)))};
 };
 // A ready pass is released on this tick. Estimate only the time to settle an offset ball.
 if(useWindow)e.releaseSafe=(o,target,passSpeed,limit)=>{
   const origin=e.state.ball,prep=Math.min(e.tickSeconds,distance(o,origin)/Math.max(3,e.playerSpeed(o)));
   for(const q of e.playersAgainst(o.side)){
     if(distance(o,q)>=limit)continue;
     const v=velocity.get(q)??{x:0,y:0};
     const reach=e.isPenaltyFoul(q.side,o)?.95:1.4;
     const dx=o.x-q.x,dy=o.y-q.y,d=distance(o,q);
     if(d<=reach||distance(q,origin)<=reach||d-prep*(dx*v.x+dy*v.y)/d<=reach)return false;
     if(e.passWindow({origin,target,passSpeed},q,v).margin+prep>=0)return false;
   }
   return true;
 };
 function risk(o,target,passSpeed){
   const a={origin:o,target,passSpeed};
   return Math.max(...e.playersAgainst(o.side).map(p=>e.passWindow(a,p).margin));
 }
 if(lead)e.leadOption=(o,p,v)=>{
   const c=lead(o,p,v);
   if(!c)return null;
   const feet=risk(o,p,e.passSpeed('lateral_support',distance(o,p)));
   const space=risk(o,c.point,e.passSpeed('through_ball',distance(o,p)));
   return space>=0&&space>feet?null:c;
 };
 e.startPass=(o,p)=>{
   const ev=start(o,p),a=e.state.activeBallAction;
   const map=new Map();
   for(const q of e.playersAgainst(o.side))map.set(q,e.passWindow(a,q));
   release.set(a,map);
   return ev;
 };
 e.interceptionChance=(q,a)=>{
   const base=chance(q,a),window=release.get(a)?.get(q);
   if(receiving||!window||a.inaccurate||['cross','long_kick'].includes(a.route))return base;
   return laneReach(q,e.state.ball,ballStart,velocity.get(q),e.tickSeconds,window.margin,e.pitch.width===24)?base:0;
 };
 e.movePlayersAndBall=()=>{
   ballStart={x:e.state.ball.x,y:e.state.ball.y};
   const prev=e.state.players.map(p=>[p,p.x,p.y]);
   advance();
   velocity.clear();
   if(e.state.phase==='open_play')for(const [p,x,y] of prev)velocity.set(p,{x:(p.x-x)/e.tickSeconds,y:(p.y-y)/e.tickSeconds});
 };
}

export function laneReach(q,ball,ballStart,v,dt,margin,shortPitch){
   const gap=distance(q,ball);
   if(gap<=.65)return true;

   const closing=v?((ball.x-q.x)*v.x+(ball.y-q.y)*v.y)/gap:0;
   // Closest simultaneous approach over the completed short-pitch tick.
   if(shortPitch&&v&&ballStart&&margin>=0){
     const x=ball.x-q.x,y=ball.y-q.y;
     const dx=ballStart.x-ball.x+v.x*dt;
     const dy=ballStart.y-ball.y+v.y*dt;
     const f=Math.max(0,Math.min(1,-(x*dx+y*dy)/(dx*dx+dy*dy||1)));
     if(Math.hypot(x+f*dx,y+f*dy)<=.65)return true;
   }
   return margin>=0&&closing>=-.5&&gap<=1.25;
}

export function carryPlan(o,q,rivals,dir,skill,bias,clamp){
 const space=b=>Math.min(...rivals.map(r=>distance(r,b)));
 const [target]=[-1,1].map(s=>clamp({x:o.x+dir,y:o.y+s*2}))
   .sort((a,b)=>space(b)-space(a));
 if(skill+3*bias>=13&&space(target)>1.55&&distance(o,target)>1.7)
   return {kind:'cut',target};
 const d=distance(o,q)||1;
 return {kind:'shield',target:clamp({x:o.x+.55*(o.x-q.x)/d,y:o.y+.55*(o.y-q.y)/d})};
}
function pressureLayer(e,style){
 let attempted=null;
 const decide=e.decidePlayerIntents.bind(e);
 e.decidePlayerIntents=()=>{
  decide();
  const o=e.state.ball.owner,f=e.flow;
  if(o!==attempted)attempted=null;
  if(!o||!f?.unit||e.state.phase!=='open_play'||e.state.activeBallAction||o.role===Position.GK)return;
  const dir=e.attackDirection(o.side),r=e.playersAgainst(o.side),w=e.pitch.width;
  const room=p=>Math.min(...r.map(q=>distance(p,q)));
  const open=p=>lane(o,p,r,w)&&room(p)>1.6;
  const {support,guard,run}=f.unit.attack;
  const near=e.playerById(support),far=e.playerById(run),safe=e.playerById(guard);
  if(!open(near)&&!open(far)){
   const u=Math.min(9,w*.23);
   const options=[-1,1].flatMap(s=>[-.65,.25].map(d=>e.clampPoint({x:o.x+d*u*dir,y:o.y+s*u})))
    .filter(b=>open(b)&&distance(b,far)>u*.7&&distance(b,safe)>u*.7&&b.x*dir<e.offsideLineProgress(o.side,o));
   const cost=b=>(b.y-o.y)*(far.y-o.y)>0;
   const score=b=>distance(b,near)-Math.min(4,room(b))+(cost(b)?1:0);
   const b=options.sort((a,b)=>score(a)-score(b))[0];
   if(b)near.currentIntent.target=b;
  }
  if(o.actionCooldown>0||distance(o,e.state.ball)>.95||f.through||f.outlet||f.range?.kind==='pass')return;
  const i=o.currentIntent;
  if(i.type==='pass'){
   const p=e.playerById(i.targetPlayerId);
   if(!p||p.role===Position.GK||room(p)>1.4||dir*(p.x-o.x)>w*.25)return;
   const alt=[near,far,safe].find(a=>a!==p&&open(a)&&open(forecast(a))&&a.x*dir<e.offsideLineProgress(o.side,o)&&room(a)>2.2);
   if(alt){
    o.currentIntent=e.intent('pass',{x:alt.x,y:alt.y},{targetPlayerId:alt.id,urgency:.75});
    f.switchTo=alt.id;
   }
  }
  if(attempted===o||style==='support'||i.type!=='dribble'||room(o)>2.3)return;
  const q=r.slice().sort((a,b)=>distance(a,o)-distance(b,o))[0];
  if((q.x-o.x)*dir<-.3)return;
  const bias=e.identity?(o.preference==='link'?-1:o.preference==='deep'?1:(o.attributes.flair-13)/7):style==='bold'?1:style==='patient'?-1:o.role===Position.ST?.5:-.5;
  const plan=carryPlan(o,q,r,dir,e.identity?13:o.attributes.dribbling,bias,p=>e.clampPoint(p));
  attempted=o;
  i.target=plan.target;
  i.urgency=plan.kind==='cut'?.85:.3;
  f.carry={id:o.id,defender:q.id,...plan};
 };
}

function approachLayer(e){
 const decide=e.decidePlayerIntents.bind(e);
 let previous,miss;
 e.afterContest=s=>{
  const attempt=s.events.find(v=>v.type==='challenge');
  if(attempt)miss=attempt.secondaryPlayerId===s.ball.ownerId&&!s.events.some(v=>v.type==='foul')?
   {id:attempt.playerId,owner:s.ball.ownerId}:null;
  if(miss?.owner!==s.ball.ownerId)miss=null;
 };
 e.decidePlayerIntents=()=>{
  decide();
  const o=e.state.ball.owner,b=e.state.ball,f=e.flow,last=previous;
  previous=o?{o,x:b.x,y:b.y}:null;
  if(!o||last?.o!==o||!f?.unit||e.state.phase!=='open_play'||e.state.activeBallAction||
    !['hold','dribble'].includes(o.currentIntent.type))return;
  const recovering=miss&&e.playerById(miss.id)?.actionCooldown>0;
  const id=recovering?miss.id:f.unit.lead;
  if(!id)return;
  const q=e.playerById(id);
  if(!q||q.role===Position.GK||q.side===o.side||distance(q,b)>3.5)return;
  const dir=e.attackDirection(o.side),step=e.playerSpeed(q)*e.tickSeconds;
  const dx=b.x-last.x,dy=b.y-last.y;
  const k=Math.min(1,step/(Math.hypot(dx,dy)||1));
  const point=e.clampPoint({x:b.x+k*dx,y:b.y+k*dy});
  // Recover goal-side during the existing cooldown. Never assign a touch.
  const contain=recovering||distance(q,point)>step+1.4;
  const target=contain?e.clampPoint({x:point.x+dir*1.4,y:point.y+.15*(e.pitch.width/2-point.y)}):point;
  q.currentIntent={...q.currentIntent,target};
  f.approach={id,kind:recovering?'recover':contain?'contain':'close'};
 };
}

// After a full tick of visible flight, track the crossing of the keeper's plane.
// Do not use the future shot result or change the keeper's speed/reach.
export function lateralTarget(k,b,dir){
 const {x:vx,y:vy}=b.velocity;
 if(vx*dir<=0||(k.x-b.x)*dir<=0)return null;
 return {x:k.x,y:b.y+(k.x-b.x)*vy/vx};
}
function trackFlight(e){
 const decide=e.decidePlayerIntents.bind(e);
 e.decidePlayerIntents=()=>{
  decide();
  const {activeBallAction:a,ball}=e.state;
  if(a?.type!=='shot'||a.previousX==null)return;
  const k=e.goalkeeperFor(e.oppositeSide(a.teamSide));
  if(!k)return;
  const target=lateralTarget(k,ball,e.attackDirection(a.teamSide));
  if(target)k.currentIntent=e.intent('hold_shape',e.clampPoint(target));
 };
}

function screenRebound(e,rules){
 const decide=e.decidePlayerIntents.bind(e);
 let marker,until=0;
 e.decidePlayerIntents=()=>{
  decide();
  const {ball,phase,time,activeBallAction,secondBall}=e.state;
  const previous=e.screeningPlayer;
  e.screeningPlayer=null;
  if(phase!=='open_play'||activeBallAction||secondBall)return;
  if(e.poke&&!ball.owner){marker=e.poke;until=time+1.5}
  else if(!marker||!ball.owner||ball.owner.side===marker.side||!previous||time>until)return;
  const side=marker.side,goal=e.goalCenterAgainst(e.oppositeSide(side)),b=e.reboundTarget();
  const range=distance(goal,b);
  if(range>rules.boxDepth||range<2)return;
  const depth=Math.min(range*.4,rules.boxDepth*.18);
  const target={x:b.x+(goal.x-b.x)*depth/range,y:b.y+(goal.y-b.y)*depth/range};
  const keeper=e.goalkeeperFor(side);
  const near=e.state.players.filter(p=>p.side===side&&p!==keeper&&distance(p,b)<rules.boxDepth*.8);
  // Leave an outlet in the small-sided game.
  if(near.length<3)return;
  const eligible=near.filter(p=>p!==marker&&p.actionCooldown<=0&&!['press','recover'].includes(p.currentIntent.type));
  const q=eligible.includes(previous)?previous:eligible.sort((a,b)=>distance(a,target)-distance(b,target))[0];
  if(!q||distance(q,target)>rules.boxDepth*.42)return;
  e.screeningPlayer=q;
  q.currentIntent={...q.currentIntent,target};
 };
}

function protectDepth(e,rules){
 const decide=e.decidePlayerIntents.bind(e),scale=rules.boxDepth;
 e.decidePlayerIntents=()=>{
  decide();
  const prev=e.depthPair;
  e.depthPair=null;
  const {phase,ball,activeBallAction:a}=e.state;
  if(phase!=='open_play'||e.screeningPlayer||(!ball.owner&&a?.type!=='pass'))return;
  const side=ball.owner?.side??a.teamSide,goal=e.goalCenterAgainst(side),dir=e.attackDirection(side);
  if(distance(ball,goal)>scale*2.4)return;
  const backs=e.playersAgainst(side).filter(p=>p.role!==Position.GK).sort((p,q)=>distance(p,ball)-distance(q,ball));
  const lead=backs[0];
  const runners=e.playersAgainst(e.oppositeSide(side)).filter(p=>p!==ball.owner&&p.role!==Position.GK&&
    (p.x-ball.x)*dir>scale*.15&&distance(p,goal)<scale*1.15&&Math.abs(p.y-goal.y)<scale*.55);
  for(const p of runners.sort((p,q)=>distance(p,goal)-distance(q,goal))){
   if(backs.some(q=>(q.x-p.x)*dir>=0&&distance(q,p)<scale*.21&&q!==prev?.mark))continue;
   const target=e.clampPoint({x:p.x+dir*Math.min(scale*.13,Math.abs(goal.x-p.x)*.45),y:p.y+(goal.y-p.y)*.35});
   const pool=backs.filter(q=>q!==lead&&q.actionCooldown<=0&&!['press','recover'].includes(q.currentIntent.type)&&distance(q,target)<scale*.65);
   if(!pool.length||!backs.some(q=>q!==lead&&!pool.includes(q)&&distance(q,goal)<scale*1.25))continue;
   const mark=prev?.runner===p&&pool.includes(prev.mark)?prev.mark:pool.sort((q,r)=>distance(q,target)-distance(r,target))[0];
   mark.currentIntent={...mark.currentIntent,target};
   e.depthPair={lead,mark,runner:p};return;
  }
 };
}

export function readsRun(a,span,margin){
 return span<=.25+a.vision/20*.55 && margin>=Math.max(0,12-a.decisions)*.012;
}
export function stride(a,vx,vy,dx,dy){
 const dot=vx*dx+vy*dy,turn=dot<.7*Math.hypot(vx,vy)*Math.hypot(dx,dy);
 return 1+((turn?a.agility:a.acceleration)-13)/32;
}

export function contextRun(e,memory){
 const {ball,players,activeBallAction}=e.state,o=ball.owner;
 if(!o||activeBallAction)return null;
 const p=players.find(q=>q.side===o.side&&q.preference);
 if(!p||p===o)return null;
 const dir=e.attackDirection(o.side),u=Math.min(10,e.pitch.width*.22);
 const rivals=e.playersAgainst(o.side),line=e.offsideLineProgress(o.side,o);
 const v=memory.get(o),advance=(p.x-o.x)*dir;
 const y=o.y+(p.y>=o.y?1:-1)*u*.75;
 const point=n=>e.clampPoint({x:dir*Math.min(line-.45,o.x*dir+n*u),y});
 const deep=point(2),near=point(.45);
 const open=b=>!rivals.some(q=>{
  const x=b.x-o.x,y=b.y-o.y;
  const t=Math.min(1,((q.x-o.x)*x+(q.y-o.y)*y)/(x*x+y*y||1));
  return t>0&&Math.hypot(q.x-o.x-t*x,q.y-o.y-t*y)<1;
 });
 const ready=v&&v.owner===o&&distance(o,ball)<.8&&v.vx*dir>=-.4&&o.currentIntent.type!=='shoot';
 const balance=players.some(q=>q.side===o.side&&q!==p&&q.role!==Position.GK&&(o.x-q.x)*dir>1);
 const danger=distance(p,e.goalCenterAgainst(p.side))<1.5*u&&advance>1&&open(p);
 const go=ready&&balance&&p.x*dir<=line&&open(deep)&&(deep.x-p.x)*dir>.5&&
  (p.preference==='deep'||(advance>0&&distance(deep,e.goalCenterAgainst(p.side))<1.6*u));
 if(!go&&(danger||!open(near)||p.preference==='deep'&&advance>u))return null;
 const run={p,kind:go?'deep':'link',goal:go?deep:near};
 if(!go)return run;
 const cover=e.clampPoint({x:p.x+dir*u*.32,y:p.y+(e.pitch.width/2-p.y)*.2});
 const marker=rivals.filter(q=>q.role!==Position.GK&&q.currentIntent.type!=='press'&&q.actionCooldown<=0&&
  distance(q,cover)<u*(.3+(q.attributes.positioning+q.attributes.marking)/80))
  .sort((a,b)=>distance(a,cover)-distance(b,cover))[0];
 return {...run,marker,cover};
}

// Use existing restart destinations. No simulated live play during setup.
function restartTravel(e){
 const place=e.placePlayersForRestart.bind(e),resolve=e.resolvePhaseAction.bind(e);
 let setup;
 e.placePlayersForRestart=(restart,taker)=>{
   const moves=e.state.players.map(p=>({p,x:p.x,y:p.y}));
   place(restart,taker);
   for(const m of moves){
     m.to={x:m.p.x,y:m.p.y};
     m.p.x=m.x;m.p.y=m.y;
   }
   setup={restart,taker,moves};
   e.state.ball.owner=null;
 };
 e.resolvePhaseAction=()=>{
   if(setup&&setup.restart===e.state.restart&&setup.restart.phase===e.state.phase){
     let moving=false;
     for(const {p,to} of setup.moves){
       const step=e.playerSpeed(p)*e.tickSeconds;
       if(distance(p,to)>.001){e.moveTowards(p,to,step);moving=true}
     }
     if(moving)return [];
     e.state.ball.owner=setup.taker;
   }
   setup=null;
   return resolve();
 };
}

export function beatMarker(before,from,to,after=to){
 const attempt=to.events.find(v=>v.type==='challenge'&&v.outcome==='miss');
 const id=to.ball.ownerId;
 if(!attempt||after.ball.ownerId!==id||!before||!id||attempt.secondaryPlayerId!==id||from.ball.ownerId!==id||before.ball.ownerId!==id)return false;
 const at=(s,key)=>s.players.find(p=>p.id===key);
 const a=at(before,id),b=at(from,id),c=at(after,id),d=at(to,attempt.playerId),q=at(after,attempt.playerId);
 if(!a||!b||!c||!d||!q)return false;
 const u=distance(a,b),v=distance(b,c);
 const dot=(b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y);
 return u>.1&&v>.25&&dot<u*v*.9&&distance(c,q)>distance(at(to,id),d)&&distance(c,after.ball)<1;
}

export function readyTouch({gap,speed,cos,skill}){
 return gap<=.87 && cos>=0 && gap/5 + speed/(22+18*skill) + (1-cos)*.18*(1-skill)<=.25;
}
function installScan(e){
 e.chase=true;
 const decide=e.decidePlayerIntents.bind(e),recover=e.detectLooseBallRecovery.bind(e);
 const plans=new Map();
 e.decidePlayerIntents=()=>{
   decide();plans.clear();
   const {phase,ball,activeBallAction:a}=e.state;
   if(phase!=='open_play'||ball.owner||a?.type==='shot')return;
   for(const p of e.state.players){
     if(p.role===Position.GK||p.actionCooldown>0||!['receive_pass','recover','attack_second_ball'].includes(p.currentIntent.type))continue;
     if(distance(p,ball)>e.playerSpeed(p)*e.tickSeconds+Math.hypot(ball.velocity.x,ball.velocity.y)*e.tickSeconds+.87)continue;
     const plan=evaluate(e,p)[0];
     if(plan.kind==='shoot'&&distance(p,e.goalCenterAgainst(p.side))>e.pitch.boxDepth)plan.kind='dribble';
     plans.set(p,plan);
   }
 };
 e.detectLooseBallRecovery=()=>{
   const b=e.state.ball,{x,y}=b.velocity;
   const events=recover(),p=b.owner,plan=plans.get(p);
   if(!plan||!events.some(v=>v.type==='recovery'))return events;
   const z=e.duelStart.get(p),vx=(p.x-z.x)/e.tickSeconds,vy=(p.y-z.y)/e.tickSeconds;
   const to=plan.p??(plan.kind==='shoot'?e.goalCenterAgainst(p.side):e.dribbleIntent(p).target);
   const cos=Math.hypot(vx,vy)<.4?1:((to.x-p.x)*vx+(to.y-p.y)*vy)/(distance(p,to)*Math.hypot(vx,vy)||1);
   const skill=(p.attributes.firstTouch+p.attributes.decisions+p.attributes.technique)/60;
   if(readyTouch({gap:distance(b,p),speed:Math.hypot(x-vx,y-vy),cos,skill})){
      // Only release the gather delay. Normal next-tick decisions recheck the live lanes.
      p.actionCooldown=Math.min(p.actionCooldown,e.tickSeconds);
      e.readyGather=(e.readyGather||0)+1;
   }
   return events;
 };
}

// Sample the observed segment up to the goal line. No future target access.
export function glove(a,b,k,dt,elapsed,end,reaction,screen,height){
 const dx=b.x-a.x,dy=b.y-a.y,speed=Math.hypot(dx,dy)/dt;
 if((k.x-a.x)*dx<0)return {reachable:false};
 let best;
 for(let i=0;i<=32;i++){
   const f=end*i/32,t=dt*f,seconds=elapsed+t,x=a.x+dx*f,y=a.y+dy*f;
   const vy=k.vy||0,brake=Math.min(t,Math.abs(vy)/10);
   const offset=vy*brake-Math.sign(vy)*5*brake*brake;
   const gap=Math.hypot(x-k.x,y-k.y-offset,Math.max(0,height(seconds)-1.55));
   const available=Math.max(0,seconds-reaction-(screen?.08:0)-Math.abs(vy)/10);
   const reach=.76+Math.min(.84,available*4.2);
   if(!best||gap-reach<best.gap-best.reach)best={gap,reach,speed,seconds,x,y,reachable:gap<=reach};
   // A central catch passes through the outer reach envelope first.
 }
 return best;
}
function installFeet(e){
 const advance=e.movePlayersAndBall.bind(e),window=e.keeperWindow.bind(e),motion=new Map();
 e.movePlayersAndBall=()=>{
   const {ball,activeBallAction:a,phase}=e.state,dt=e.tickSeconds;
   const side=a?.teamSide??ball.owner?.side;
   if(phase!=='open_play'){motion.clear();return advance()}
   if(!side)return advance();
   const k=e.goalkeeperFor(e.oppositeSide(side)),goal=e.goalCenterAgainst(side);
   if(!k||distance(ball,goal)>2*e.pitch.boxDepth){motion.clear();return advance()}
   const y=k.y,vy=motion.get(k)||0,shot=a?.type==='shot';
   let target=k.currentIntent.target;
   if(shot){
     const delta=Math.sign(vy)*Math.min(Math.abs(vy),10*dt);
     target={x:k.x,y:y+dt*(vy-delta/2)};
     a.stepVy=vy;
     if(a.screen==null){
       const dx=ball.x-k.x,dy=ball.y-k.y,l=Math.hypot(dx,dy)||1;
       a.screen=e.state.players.some(p=>{
         const d=((p.x-k.x)*dx+(p.y-k.y)*dy)/l;
         return p!==a.from&&p!==k&&d>0&&d<l-.4&&Math.abs((p.x-k.x)*dy-(p.y-k.y)*dx)<.3*l;
       });
     }
   }else{
     // Track a rolling pass by one braking step; set before a controlled strike.
     const lead=a?.type==='pass'?dt:0;
     const bx=ball.x+ball.velocity.x*lead,by=ball.y+ball.velocity.y*lead;
     const depth=Math.min(Math.abs(goal.x-target.x),Math.abs(goal.x-bx)*.45);
     const aim=goal.y+(by-goal.y)*depth/Math.max(.1,Math.abs(goal.x-bx));
     const err=aim-y,desired=Math.sign(err)*Math.min(e.playerSpeed(k),Math.sqrt(20*Math.abs(err)),Math.abs(err)/dt);
     const next=vy+Math.max(-10*dt,Math.min(10*dt,desired-vy));
     target={x:goal.x-e.attackDirection(side)*depth,y:y+next*dt};
   }
   const old=k.currentIntent;k.currentIntent={...old,target:e.clampPoint(target)};
   try{return advance()}finally{k.currentIntent=old;motion.set(k,(k.y-y)/dt)}
 };
 e.keeperWindow=(a,k,dir)=>{
   const w=window(a,k,dir);
   if(!w.on||!k||a.stepVy==null)return w;
   const p={x:a.previousX??a.origin.x,y:a.previousY??a.origin.y},b=e.state.ball;
   const end=Math.min(1,((dir>0?e.pitch.length:0)-p.x)/(b.x-p.x));
   const hit=glove(p,b,{...a.keeperStart,vy:a.stepVy},e.tickSeconds,a.flightSeconds||0,end,.22-.08*k.attributes.reflexes/20,a.screen,t=>e.shotHeight(a,t));
   if(hit.reachable)a.glove=hit;
   return {...hit,on:true};
 };
}

export function finishNow(e,o){
 const b=e.state.ball,g=e.goalCenterAgainst(o.side),dx=g.x-b.x,dy=g.y-b.y,w=e.pitch.goalWidth;
 const range=distance(b,g),dt=e.tickSeconds;
 if(o.actionCooldown>0||distance(b,o)>.87||range>e.pitch.boxDepth||!dx)return;
 const angle=Math.atan2(dy+w/2,Math.abs(dx))-Math.atan2(dy-w/2,Math.abs(dx));
 const speed=Math.min(27,14+range*.58),prev=(e.beforeDecision??e.duelStart)?.get(o)??o;
 const backwards=Math.max(0,(prev.x-o.x)*Math.sign(dx)/dt);
 const prep=Math.max(0,backwards/10-dt*o.attributes.technique/20);
 const rivals=e.playersAgainst(o.side);
 function laneAt(f,wait){
   const aim={x:g.x,y:g.y+w*f},l=distance(b,aim),vx=dx*speed/l,vy=(aim.y-b.y)*speed/l;
   let margin=Infinity,field=Infinity,standing=Infinity;
   for(const p of rivals){
     const old=(e.beforeDecision??e.duelStart)?.get(p)??p,ux=(p.x-old.x)/dt,uy=(p.y-old.y)/dt;
     const x=p.x-b.x+ux*wait,y=p.y-b.y+uy*wait;
     if(x*dx<=0)continue;
     const h=vx-ux,k=vy-uy,t=Math.max(0,Math.min(l/speed,(x*h+y*k)/(h*h+k*k||1)));
     const keeper=p.role===Position.GK;
     const reach=keeper?.76+Math.min(.84,4.2*Math.max(0,t-.22+.08*p.attributes.reflexes/20)):.78;
     const gap=Math.hypot(x-h*t,y-k*t)-reach;
     const at=Math.max(0,Math.min(l/speed,(x*vx+y*vy)/(speed*speed)));
     standing=Math.min(standing,Math.hypot(x-vx*at,y-vy*at)-reach);
     margin=Math.min(margin,gap);
     if(!keeper)field=Math.min(field,gap);
   }
   return {aim,margin:Math.min(standing,margin),field,range,speed,angle};
 }
 const choices=[0,-.36,.36].map(f=>({...laneAt(f,0),next:laneAt(f,dt).margin}));
 const best=choices.sort((a,b)=>b.margin-a.margin)[0];
 return {...best,prep,open:prep<=0&&angle>.30&&best.margin>.11,blocked:choices.every(c=>c.field<=0),closing:best.next<=.11};
}
function installTiming(e){
 const decide=e.decidePlayerIntents.bind(e);
 e.decidePlayerIntents=()=>{
   const ret=decide(),o=e.state.ball.owner;
   const last=e.lastDecision;
   e.beforeDecision=last?.time===e.state.time-e.tickSeconds?last.points:null;
   e.lastDecision=e.state.phase==='open_play'?{time:e.state.time,points:new Map(e.state.players.map(p=>[p,{x:p.x,y:p.y}]))}:null;
   if(!o||o.role===Position.GK||e.state.phase!=='open_play'||e.state.activeBallAction)return ret;
   const i=o.currentIntent,plan=finishNow(e,o);
   if(!plan)return ret;
   if(plan.open&&plan.range<=Math.min(9,e.pitch.boxDepth)&&(plan.closing||i.type==='dribble'||i.type==='shoot')){
     o.currentIntent={...e.intent('shoot',plan.aim,{urgency:.9,duration:1}),windowPlan:plan};
   }else if(i.type==='shoot'&&(plan.blocked||plan.prep>0)){
     o.currentIntent=e.dribbleIntent(o);
   }
   e.onTiming?.(o,plan,i);
   return ret;
 };
}

// All coordinates below face the opponent's goal, independent of half.
function restartLayout(e,rules){
 const {length:L,width:W,clearance:C,boxDepth:D,boxWidth:B}=rules,M=W/2;
 const kick=e.resetForKickoff.bind(e),penalty=e.executePenalty.bind(e);
 e.resetForKickoff=side=>{
   kick(side);
   const striker=e.playersForSide(side).find(p=>p.role===Position.ST);
   if(striker&&striker!==e.state.ball.owner){
     e.state.ball.owner.actionCooldown=0;e.state.ball.owner=striker;striker.actionCooldown=.6;e.registerTouch(striker);
   }
   place('kickoff',side,e.state.ball.owner);
 };
 e.placePlayersForRestart=(r,p)=>{e.updateTacticalTargetPositions();place(r.phase,r.teamSide,p)};
 e.executePenalty=()=>{
   const events=penalty(),b=e.state.ball;
   if(b.owner?.role===Position.GK){
     b.x=b.owner.x;b.y=b.owner.y;
     if(events.some(v=>v.outcome==='save_rebound')){b.owner=null;b.velocity=e.velocityTowards(b,{x:L/2,y:M},6)}
   }
   return events;
 };
 function place(kind,side,taker){
   const dir=e.attackDirection(side),X=x=>dir>0?x:L-x,b=e.state.ball,u=X(b.x),v=b.y,s=v<M?1:-1;
   const used=[],clamp=(x,a,z)=>Math.max(a,Math.min(z,x));
   function put(p,x,y,fixed=false){
     const own=p.side===side;
     for(let i=0;i<1200;i++){
       const radius=.52*Math.sqrt(i),angle=2.4*i;
       const z=fixed?x:clamp(x+radius*Math.cos(angle),.25,L-.25);
       const h=fixed?y:clamp(y+radius*Math.sin(angle),.25,W-.25);
       const gap=Math.hypot(z-u,h-v);
       if(!fixed){
         if(kind==='kickoff'&&(own?z>L/2-.2:z<L/2+.2))continue;
         if((!own||kind==='penalty')&&gap<C+.02)continue;
         if(kind==='goal_kick'&&!own&&z<=D&&Math.abs(h-M)<=B/2)continue;
         if(kind==='penalty'&&z>=Math.min(L-D,u))continue;
         if(used.some(q=>Math.hypot(z-q.z,h-q.h)<1.1))continue;
       }
       used.push({z,h});p.x=X(z);p.y=h;
       p.currentIntent=e.intent('hold_shape',{x:p.x,y:p.y});return;
     }
     throw Error('No restart slot '+kind);
   }
   put(taker,u,v,true);
   for(const own of [true,false]){
     const team=e.playersForSide(own?side:e.oppositeSide(side)).filter(p=>p!==taker);
     const k=team.find(p=>p.role===Position.GK);
     if(k)put(k,own?D*.26:kind==='penalty'?L:L-D*.18,M,kind==='penalty'&&!own);
     const field=team.filter(p=>p!==k),n=field.length;
     const shape=e.pitch.shapes?.[e.tactics(own?side:e.oppositeSide(side)).formation];
     if(kind==='kickoff'&&shape&&e.tactics(own?side:e.oppositeSide(side)).formation!=='4-3-3'){
       for(const p of field){
         const slot=shape.order[shape.roles.indexOf(Position[p.role])];
         const row=shape.rows.findIndex(r=>r.includes(slot)),line=shape.rows[row];
         const depth=L*(.19+.25*(row-1)/(shape.rows.length-2));
         const y=M+W*.76*((line.indexOf(slot)+.5)/line.length-.5);
         put(p,own?depth:L-depth,y);
       }
       continue;
     }
     const wall=kind==='free_kick'&&Math.hypot(L-u,M-v)<2.5*D?Math.min(3,Math.floor(n/2)):0;
     const targets=[];
     if(kind==='corner'||wall){
       if(!own)for(let j=0;j<wall;j++){
         const a=Math.atan2(M-v,L-u)+(j-(wall-1)/2)*1.15/C;
         targets.push([u+(C+.15)*Math.cos(a),v+(C+.15)*Math.sin(a)]);
       }
       if(own)targets.push([u-C*.65,v+s*C*.7]);
       const count=Math.min(4,Math.floor((n-(own?1:wall))*.65));
       for(let j=0;j<count;j++)targets.push([L-D*(.5+.23*(j%2))+(own?0:1.25),M+s*B*[-.16,.16,0,.3][j]]);
     }else if(kind==='throw_in'){
       targets.push([u-C*.65,v+s*C*(own?.7:1.2)],[u+C*1.3,v+s*C*(own?.6:1.1)]);
     }else if(kind==='goal_kick'&&own){
       targets.push([D*.85,M-B*.4],[D*.85,M+B*.4],[L*.47,M]);
     }else if(kind==='kickoff'&&own)targets.push([u-C*.6,M+C*.35]);
     const remaining=n-targets.length;
     for(let j=0;j<remaining;j++){
       const row=Math.floor(j/Math.ceil(remaining/3)),cols=Math.ceil(remaining/3),size=Math.min(cols,remaining-row*cols);
       const y=W*(.12+.76*((j%cols)+.5)/size);
       let x=kind==='kickoff'?L*(.44-.13*row):kind==='penalty'?L-D-C*.7-row*D*.45:
         kind==='goal_kick'?L*(.32+.18*row):clamp(u,L*.3,L*.86)-D*(.35+.95*row);
       if(!own&&kind!=='penalty')x=kind==='kickoff'?L-x:kind==='goal_kick'?x+D*.6:Math.min(L-D*.3,x+D*.6);
       if((kind==='corner'||wall)&&own&&j===remaining-1)x=L*.48;
       if(kind==='free_kick'&&!wall&&!own)x=Math.max(x,u+C+row*D*.45);
       if(kind==='free_kick'&&!wall&&own&&j===0)x=u+C;
       targets.push([x,y]);
     }
     for(const [x,y] of targets){
       field.sort((a,b)=>Math.hypot(X(a.target.x)-x,a.target.y-y)-Math.hypot(X(b.target.x)-x,b.target.y-y));
       put(field.shift(),x,y);
     }
   }
 }
}
