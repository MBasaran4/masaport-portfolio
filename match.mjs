import {CommandGate} from './dist/command-gate.js';

export const grace=180_000;
const phases={roll:[30,'roll'],buy:[20,'auction'],manage:[60,'end']};
const activity={
 opening:['startRoll'],choice:['chooseCash','chooseRent'],roll:['roll','payJail','useCard'],buy:['buy','auction'],
 manage:['end','build','sell','mortgage','unmortgage'],debt:['sell','mortgage','bankrupt']
};

// Clock events and socket commands run serially. Only mandatory decision time counts.
export class Match {
 generation=0;
 deadline=null;
 roll=[];
 constructor(gameId,initial,members,rng,now,publish){
  this.gameId=gameId;
  this.members=members;
  this.publish=publish;
  this.gate=new CommandGate(gameId,initial,()=>{
   const value=rng();
   if(this.roll.length<2)this.roll.push(1+Math.floor(value*6));
   return value;
  },true);
  this.state=this.gate.snapshot();
  this.idle=initial.players.map(()=>({ms:0,votes:new Set(),epoch:0}));
  this.checked=now;
  this.schedule(null,now);
 }
 eligible(id){
  const m=this.members.find(x=>x.seat===id);
  return !!m?.ws&&!m.leaving&&!this.state.players[id].out&&this.state.phase!=='finished';
 }
 track(now){
  const {phase,active}=this.state;
  if(activity[phase]&&this.eligible(active)){
   this.idle[active].ms+=Math.max(0,Math.min(now,this.deadline??now)-this.checked);
  }
  this.checked=Math.max(this.checked,now);
 }
 afk(now){
  this.track(now);
  const alerts=[];
  for(const [target,a] of this.idle.entries()){
   if(a.ms<60000||!this.eligible(target))continue;
   const voters=this.members.filter(m=>m.seat!==target&&!m.leaving&&!this.state.players[m.seat].out).map(m=>m.seat);
   alerts.push({target,epoch:a.epoch,canVote:a.ms>=120000,needed:Math.floor(voters.length/2)+1,
    votes:voters.filter(id=>a.votes.has(id))});
  }
  return alerts;
 }
 vote(member,target,epoch,now){
  const alert=this.afk(now).find(a=>a.target===target);
  if(!alert?.canVote||alert.epoch!==epoch||target===member.seat||!this.eligible(member.seat)||
     this.idle[target].votes.has(member.seat))return false;
  this.idle[target].votes.add(member.seat);
  if(alert.votes.length+1>=alert.needed){
   this.members.find(m=>m.seat===target).leaving=true;
   this.departures(now);
  }
  return true;
 }
 schedule(before,now){
  const s=this.state;
  if(before?.phase===s.phase&&before.active===s.active)return;
  this.generation++;
  this.deadline=null;
  if(s.phase==='finished'){this.finishedAt=now;return}
  if(s.auction){
   this.auctionStart=now;
   this.deadline=now+20000;
  }else if(phases[s.phase])this.deadline=now+phases[s.phase][0]*1000;
 }
 changed(action,now,actor){
  this.track(now);
  const before=this.state;
  this.state=this.gate.snapshot();
  if(actor===before.active&&(activity[before.phase]?.includes(action)||
     action==='accept'&&before.phase==='debt')){
   this.idle[actor]={ms:0,votes:new Set(),epoch:this.idle[actor].epoch+1};
  }
  this.schedule(before,now);
  if(action==='bid'&&this.state.auction&&this.deadline-now<5000){
   this.deadline=Math.min(this.auctionStart+90000,now+5000);
   this.generation++;
  }
  this.publish({action,...(action==='roll'?{dice:this.roll}:{})});
 }
 expire(now,generation){
  if(generation!==this.generation||this.deadline===null||now<this.deadline)return false;
  this.roll=[];
  if(this.state.auction){
   this.gate.closeAuction(now);
   this.changed('auction',now);
  }else{
   const type=phases[this.state.phase][1];
   this.gate.timeout({type,actor:this.state.active},now);
   this.changed(type,now);
  }
  this.departures(now);
  return true;
 }
 departures(now){
  this.track(now);
  for(const m of this.members)if(!m.ws&&now-m.offline>=grace)m.leaving=true;
  // Revisit creditors after the debtor settles. A continuation can open an auction.
  while(!this.state.auction&&this.state.phase!=='finished'){
   const m=this.members.find(x=>x.leaving&&!this.state.players[x.seat].out&&this.state.debt?.creditor!==x.seat);
   if(!m)break;
   this.gate.withdraw(m.seat,now);
   this.changed('withdraw',now);
  }
 }
 command(member,msg,now,reply){
  if(this.expire(now,this.generation))return reply({ok:false,code:'EXPIRED',version:this.state.version});
  this.departures(now);
  if(!member.ws||member.leaving)return reply({ok:false,code:'ILLEGAL_MOVE',version:this.state.version});
  this.roll=[];
  const receipt=this.gate.handle(member.seat,msg,now);
  reply(receipt);
  if(receipt.ok&&!receipt.replayed){
   this.changed(msg.action.type,now,member.seat);
   this.departures(now);
  }
 }
}
