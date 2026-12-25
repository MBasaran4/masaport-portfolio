// Discrete rolling trajectory, using the loose ball's existing turf drag.
const drag=.9;
export function plan(e,b,target,p,speed,side){
 const d=e.distance(b,target),dt=e.tickSeconds;
 if(d<.1||!p)return null;
 const control=e.playerSpeed(p)*(1+p.attributes.firstTouch/20);
 const reach=Math.max(0,e.distance(p,target)-.55)/e.playerSpeed(p);
 let best;
 const rivals=e.playersAgainst(side);
 for(let n=1;n<=Math.ceil(d/(dt*6))+4;n++){
   const v=d*(1-drag)/(dt*(1-drag**n));
   if(v>Math.max(30,speed)&&n>1)continue;
   const arrival=v*drag**n;
   let margin=-Infinity;
   for(const q of rivals){
     const f=Math.max(0,Math.min(1,((q.x-b.x)*(target.x-b.x)+(q.y-b.y)*(target.y-b.y))/(d*d)));
     const t=dt*Math.log(1-f*(1-drag**n))/Math.log(drag);
     const gap=Math.hypot(q.x-b.x-(target.x-b.x)*f,q.y-b.y-(target.y-b.y)*f);
     margin=Math.max(margin,t-Math.max(0,gap-.65)/e.playerSpeed(q));
   }
   const cost=Math.abs(n*dt-d/speed)+2*Math.max(0,reach-n*dt)+Math.max(0,margin)+Math.max(0,arrival-control)/control;
   if(!best||cost<best.cost)best={v,n,arrival,cost};
 }
 return best;
}
export function install(e){
 const start=e.startPass.bind(e),move=e.movePlayersAndBall.bind(e),detect=e.detectPassOutcome.bind(e);
 e.rollout=true;
 e.startPass=(o,p)=>{
   const event=start(o,p),a=e.state.activeBallAction,b=e.state.ball;
   if(e.planDelivery||a?.type!=='pass')return event;
   // Never compensate for the actual execution error.
   const aim=a.inaccurate?e.passTargetPoint(o,p,a.route,a.passSpeed):a.target;
   const c=plan(e,b,aim,p,a.passSpeed,o.side);
   if(!c)return event;
   a.plan=c;
   a.passSpeed=c.v;
   a.estimatedArrivalTime=e.state.time+c.n*e.tickSeconds;
   b.velocity=e.velocityTowards(b,a.target,c.v);
   return event;
 };
 e.movePlayersAndBall=()=>{
   const b=e.state.ball,a=e.state.activeBallAction;
   if(!a?.plan)return move();
   const {x,y}=b.velocity;
   a.end={x:b.x+x*e.tickSeconds,y:b.y+y*e.tickSeconds};
   move();
   if(!b.owner&&a===e.state.activeBallAction)b.velocity={x:x*drag,y:y*drag};
 };
 e.detectPassOutcome=a=>{
   if(!a.plan)return detect(a);
   if(e.ballOutsidePitch())return [];
   a.passSpeed=Math.hypot(e.state.ball.velocity.x,e.state.ball.velocity.y);
   const events=detect(a);
   if(a.end&&events.some(v=>['heavy_pass','misplaced_pass'].includes(v.outcome))){
      Object.assign(e.state.ball,a.end);
      if(e.ballOutsidePitch())return [];
   }
   return events;
 };
}
