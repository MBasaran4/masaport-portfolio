import {install as flight} from './pass-chain.mjs';
const drag=.9;
export function choose(e,o,p,aim,pace,route,vel,visit){
 const b=e.state.ball,dt=e.tickSeconds,run=['through_ball','overlap_pass','underlap_pass'].includes(route);
 const rivals=e.playersAgainst(o.side),a=p.attributes;
 const speed=e.playerSpeed(p),v=vel.get(p)||{x:0,y:0};
 const points=visit?[0,.55,1]:run?[1,.7,.4]:[0,.45,1];
 const dir=e.attackDirection(o.side),tactics=e.tactics(o.side),skill=o.attributes;
 const pressure=e.pressureAround(o);
 const willingness=(skill.flair/20+tactics.tempo/100+(tactics.style==='direct'?1:tactics.style==='short'?0:.5))/3;
 const sight=(skill.vision+skill.decisions)/40;
 const space=q=>Math.min(speed,...rivals.map(r=>e.distance(r,q)));
 const initial=space(p);
 let best;
 for(const f of points){
   const q={x:p.x+(aim.x-p.x)*f,y:p.y+(aim.y-p.y)*f};
   const edge=Math.min(q.x,e.pitch.length-q.x,q.y,e.pitch.width-q.y);
   if(edge<0)continue;
   const d=e.distance(b,q),gap=e.distance(p,q);
   if(d<.1)continue;
   const along=((q.x-p.x)*v.x+(q.y-p.y)*v.y)/(gap||1);
   const accel=(along<0?a.agility:a.acceleration)/2;
   const first=Math.max(1,Math.floor(d/(pace*dt)));
   for(let n=first;n<=first+5;n++){
     const t=n*dt,launch=d*(1-drag)/(dt*(1-drag**n)),arrival=launch*drag**n;
     if(launch>30)continue;
     const ramp=Math.min(t,Math.max(0,(speed-along)/accel));
     const reach=along*ramp+.5*accel*ramp*ramp+speed*(t-ramp);
     const relative=Math.hypot((q.x-b.x)*arrival/d-v.x,(q.y-b.y)*arrival/d-v.y);
     const capacity=speed*(1+a.firstTouch/20);
     let risk=0;
     for(const r of rivals){
       const u=Math.max(0,Math.min(1,((r.x-b.x)*(q.x-b.x)+(r.y-b.y)*(q.y-b.y))/(d*d)));
       const eta=dt*Math.log(1-u*(1-drag**n))/Math.log(drag);
       const dist=Math.hypot(r.x-b.x-u*(q.x-b.x),r.y-b.y-u*(q.y-b.y));
       risk=Math.max(risk,eta-Math.max(0,dist-.65)/e.playerSpeed(r));
     }
     const late=Math.max(0,gap-.55-reach)/speed;
     const cost=3*late+Math.max(0,relative/capacity-1)+risk*o.attributes.decisions/10+
        Math.abs(t-d/pace)+Math.abs(f-(run?1:0))*gap/speed*.35+
        Math.max(0,arrival*dt-edge)/speed;
     const candidate={q,n,v:launch,cost,arrival,risk,late};
     e.inspectDelivery?.(candidate);
     if(e.valueDelivery && !late && !risk && relative<=capacity && edge>=.55){
       const gain=(q.x-p.x)*dir;
       const next=space(q);
       if(gain>0 && next>.87 && (q.x-b.x)*dir>0){
         // Value time saved on the next carry only when a usable exit remains.
         const exit={x:q.x+dir*Math.min(speed*dt,e.pitch.length/20),y:q.y};
         const clear=space(exit)>.87 && exit.x>0 && exit.x<e.pitch.length;
         const split=rivals.some(r=>(r.x-p.x)*dir>=0&&(q.x-r.x)*dir>0&&Math.abs(r.y-q.y)<speed);
         const room=Math.max(0,Math.min(1,(next-.87)/Math.max(.87,initial-.87)));
         candidate.reward=gain/speed*sight*(1+willingness)*(1-pressure)*room*
            ((clear?1:.25)+(split?.5:0));
         candidate.cost-=candidate.reward;
       }
     }
     visit?.(candidate);
     if(!best||candidate.cost<best.cost)best=candidate;
   }
 }
 return best;
}
// Compare all legal receivers in the same release frame.
// A clear shooting lane outranks a controllable one-on-one, then normal circulation.
function chanceTier(e,o,p,c,v,margin,goal,rivals){
 if(c.risk>0||margin<=0||e.distance(o,c.q)>e.playerSpeed(o)*o.attributes.vision)return 0;
 const q=c.q,b=e.state.ball,d=e.distance(b,q)||1,s=e.playerSpeed(p);
 const relative=Math.hypot((q.x-b.x)*c.arrival/d-v.x,(q.y-b.y)*c.arrival/d-v.y);
 const turn=Math.max(0,-v.x*e.attackDirection(o.side))/(p.attributes.agility/2);
 const settle=.18+.27*Math.min(1,relative/(2*s))*(1-p.attributes.firstTouch/20)+turn;
 if(margin<settle||relative>s*(1+p.attributes.firstTouch/20))return 0;
 const dx=goal.x-q.x,w=e.pitch.goalWidth/2,range=e.distance(q,goal);
 if(range>e.pitch.boxDepth+s*e.tickSeconds*2||Math.abs(dx)<.4||Math.abs(goal.y-q.y)>w+Math.abs(dx)*.25)return 0;
 const keeper=e.goalkeeperFor(e.oppositeSide(o.side));
 const clear=k=>!rivals.some(r=>{
   const dy=goal.y+k*w-q.y;
   const t=((r.x-q.x)*dx+(r.y-q.y)*dy)/(dx*dx+dy*dy);
   if(t<=0||t>1)return false;
   const sec=t*Math.hypot(dx,dy)/20;
   const reach=r===keeper?.76+Math.min(.84,Math.max(0,sec-.22+.08*r.attributes.reflexes/20)*4.2)
     :.65+e.playerSpeed(r)*(settle+sec);
   return Math.hypot(r.x-q.x-t*dx,r.y-q.y-t*dy)<=reach;
 });
 if([-.8,0,.8].some(clear))return 2;
 // Keeper covers the posts but there is time for a forward touch before pressure.
 return margin>=settle+e.tickSeconds&&rivals.every(r=>r===keeper||
    e.distance(r,q)>e.playerSpeed(r)*(settle+e.tickSeconds)+s*e.tickSeconds)?1:0;
}
export function joint(e,o,vel=new Map()){
 const t=e.tactics(o.side),dir=e.attackDirection(o.side),b=e.state.ball;
 const sight=(o.attributes.vision+o.attributes.decisions)/40;
 const ambition=(o.attributes.flair/20+e.tacticalDirectness(t)+t.tempo/100)/3;
 const pressure=e.pressureAround(o),rivals=e.playersAgainst(o.side);
 const max=e.maxOpenPlayPassDistance(t),line=e.offsideLineProgress(o.side,o);
 const team=e.playersForSide(o.side),goal=e.goalCenterAgainst(o.side);
 let best;
 for(const p of team){
   const d=e.distance(b,p);
   if(p===o||d<1||d>max||(e.pitch.offside&&p.x*dir>line))continue;
   const route=e.passRoute(o,p),pace=e.passSpeed(route,d);
   const aim=e.passTargetPoint(o,p,route,pace);
   choose(e,o,p,aim,pace,route,vel,c=>{
     if(c.late>0||c.v>30)return;
     const q=c.q,progress=(q.x-b.x)*dir;
     const edge=Math.min(q.x,e.pitch.length-q.x,q.y,e.pitch.width-q.y);
     if(edge<.55)return;
     const margin=Math.min(...rivals.map(r=>Math.max(0,e.distance(r,q)-.65)/e.playerSpeed(r)))-c.n*e.tickSeconds;
     const gain=(e.distance(b,goal)-e.distance(q,goal))/e.playerSpeed(p);
     const outlet=team.some(r=>r!==p&&r!==o&&(r.x-q.x)*dir>0&&
       e.distance(r,q)<max/2&&rivals.every(s=>e.distance(s,r)>1.5));
     const useful=gain*sight*(1-pressure)*(.5+ambition)+Math.min(1,margin)+(outlet?.3:0);
     const exposure=c.risk*(2-ambition)+c.n*e.tickSeconds*(.3+pressure);
     // Time needed to correct a run if the target forces braking or reversal.
     const v=vel.get(p)??{x:0,y:0},time=c.n*e.tickSeconds;
     const drift=Math.hypot(p.x+v.x*time-q.x,p.y+v.y*time-q.y);
     const score=useful-exposure-c.cost-drift/e.playerSpeed(p)+(progress<0?pressure:0);
     const chance=e.priority?chanceTier(e,o,p,c,v,margin,goal,rivals):0;
     const option={...c,score,route,receiver:p.id,margin,chance};
     e.traceChoice?.(option);
     if(!best||chance>best.chance||(chance===best.chance&&score>best.score))best=option;
   });
 }
 return best;
}
export function install(e){
 const vel=new Map();
 e.planDelivery=(o,p,aim,speed,route)=>choose(e,o,p,aim,speed,route,vel);
 if(e.jointDelivery){
   const decide=e.decidePlayerIntents.bind(e);
   e.decidePlayerIntents=()=>{
     const result=decide(),o=e.state.ball.owner;
     if(o&&o.currentIntent.type==='pass'&&!o.currentIntent.distribution&&o.actionCooldown<=0&&e.state.phase==='open_play'){
       if(e.priority&&e.cleanFinish(o)&&e.pressureAround(o)<.15&&e.distance(o,e.state.ball)<=.87){
         o.currentIntent=e.intent('shoot',e.goalCenterAgainst(o.side),{urgency:.9,duration:1});
         return result;
       }
       const plan=joint(e,o,vel);
       o.currentIntent=plan?{...o.currentIntent,target:plan.q,targetPlayerId:plan.receiver,delivery:plan}
         :e.intent('hold',{x:o.x,y:o.y});
     }
     return result;
   };
 }
 flight(e);
 const move=e.movePlayersAndBall.bind(e);
 e.movePlayersAndBall=()=>{
   const prior=e.state.players.map(p=>[p,p.x,p.y]);
   move();
   for(const [p,x,y] of prior)vel.set(p,{x:(p.x-x)/e.tickSeconds,y:(p.y-y)/e.tickSeconds});
 };
}
