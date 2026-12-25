// Production rules and real monotonic time, loopback only.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {debtAction} from './debt-action.mjs';
import {createService} from '../server.mjs';
import {grace} from '../match.mjs';

const minutes=Number(process.argv[2]??15);
assert.ok(minutes>0&&minutes<=120);
assert.equal(grace,180000);
process.env.NODE_ENV='production';
delete process.env.RENDER;
const app=createService();
app.listen(0,'127.0.0.1');await once(app,'listening');
const host='127.0.0.1:'+app.address().port;
const start=performance.now(),cpu=process.cpuUsage(),clients=new Set();
const stats={commands:0,replays:0,rejected:0,races:0,resumes:0,rematches:0,votes:0,debtDrops:0,auctionDrops:0,errors:0};
let failure;
function report(){
 const usage=process.cpuUsage(cpu);
 console.log({seconds:Math.round((performance.now()-start)/1000),...stats,
 cpuSeconds:Math.round((usage.user+usage.system)/1e6),rssMiB:Math.round(process.memoryUsage().rss/1048576),
 heapMiB:Math.round(process.memoryUsage().heapUsed/1048576),...app.resources()});
}
async function until(done,timeout=6000){
 const limit=performance.now()+timeout;
 while(!done()){
  if(failure)throw failure;
  assert.ok(performance.now()<limit,String(done));await wait(20);
 }
}
async function connect(message){
 const ws=new WebSocket('ws://'+host+'/ws',{origin:'http://'+host});
 const c={ws,send:data=>ws.send(JSON.stringify(data)),errors:[]};
 clients.add(c);
 ws.on('close',()=>clients.delete(c));
 ws.on('error',err=>failure=err);
 ws.on('message',raw=>{
  const m=JSON.parse(raw);
  if(m.type==='error')c.errors.push(m.code);
  if(m.type==='ack'&&m.replayed)stats.replays++;
  if(m.type==='session')c.session={type:'resume',code:m.code,token:m.token};
  if(m.type==='snapshot'||m.type==='lobby')c.last=m;
  if(m.afk)c.afk=m.afk;
 });
 await once(ws,'open');c.send({...message});
 await until(()=>c.last||c.errors.length);
 assert.deepEqual(c.errors,[]);
 return c;
}
async function room(n){
 const cs=[];
 for(let i=0;i<n;i++)cs.push(await connect({resumable:true,name:'Test'+i,...(i?
  {type:'join',code:cs[0].last.code}:{type:'create',map:n===4?'world':'tr',settings:{mode:'plus'}})}));
 return cs;
}
async function begin(cs){
 for(const c of cs)c.send({type:'ready',ready:true});
 await until(()=>cs[0].last.players.length===cs.length&&cs[0].last.players.every(p=>p.ready));
 cs[0].send({type:'start'});
 await until(()=>cs.every(c=>c.last.type==='snapshot'));
}
async function vote(){
 const cs=await room(2);await begin(cs);
 const voter=cs[1];
 await until(()=>voter.afk.some(a=>!a.canVote),65000);
 await until(()=>voter.afk.some(a=>a.canVote),65000);
 const [{target,epoch,needed}]=voter.afk;
 assert.equal(needed,1);
 voter.send({type:'vote',gameId:voter.last.gameId,target,epoch});
 await until(()=>voter.last.state.phase==='finished');
 stats.votes++;voter.ws.close();
}
async function play(n,end){
 const cs=await room(n);await begin(cs);
 let first=true,race=false;
 while(performance.now()<end){
  const {state:s,gameId}=cs[0].last;
  for(const c of cs){assert.deepEqual(c.last.state,s);assert.deepEqual(c.errors,[])}
  if(s.phase==='finished'){
   cs.find(c=>c.last.host===c.last.seat).send({type:'rematch',gameId});
   await until(()=>cs.every(c=>c.last.type==='lobby'));
   cs.sort((a,b)=>a.last.index-b.last.index);
   await begin(cs);stats.rematches++;continue;
  }
  const a=s.auction;
  const actor=a?.next??s.active;
  const index=cs.findIndex(c=>c.last.seat===actor);
  if(first||a&&!stats.auctionDrops||s.debt&&!stats.debtDrops){
   const old=cs[index];old.ws.terminate();await once(old.ws,'close');
   cs[index]=await connect(old.session);
   assert.equal(cs[index].last.seat,actor);
   assert.notEqual(cs[index].session.token,old.session.token);
   stats.resumes++;if(a)stats.auctionDrops++;if(s.debt)stats.debtDrops++;
  }
  const c=cs[index];
  const type={opening:'startRoll',roll:'roll',choice:'chooseCash',buy:!race||s.players[actor].cash<150?'auction':'buy',manage:'end',auction:'pass'}[s.phase];
  const packet=action=>({gameId,requestId:'soak-run-'+stats.commands++,expectedVersion:s.version,action});
  if(first){
   c.send(packet({type,actor:99}));
   c.send({...packet({type}),expectedVersion:s.version+1});
   await until(()=>c.errors.length===2);
   assert.deepEqual(c.errors.splice(0),['BAD_REQUEST','STALE_VERSION']);stats.rejected+=2;
  }
  if(a&&!race){
   const bidders=cs.filter(x=>s.players[x.last.seat].cash>=10&&!s.players[x.last.seat].out);
   assert.ok(bidders.length>=2);
   for(const b of bidders.slice(0,2))b.send(packet({type:'bid',amount:10}));
   await until(()=>bidders.some(b=>b.errors.length));
   assert.deepEqual(bidders.flatMap(b=>b.errors.splice(0)),['STALE_VERSION']);
   stats.races++;stats.rejected++;race=true;
  }else{
   const msg=packet(s.phase==='debt'?debtAction(s):{type:type==='buy'&&s.players[actor].cash<500?'auction':type});
   c.send(msg);if(first)c.send(msg);
  }
  await until(()=>cs.every(x=>x.last.state.version===s.version+1));
  first=false;await wait(200);
 }
}
const log=setInterval(report,60000);
try{
 report();
 const end=start+minutes*60000;
 await Promise.all([play(2,end),play(4,end),...(minutes>=2.2?[vote()]:[])]);
 report();
 assert.equal(stats.replays,2);
 for(const c of clients)c.ws.close();
 await until(()=>!app.resources().sockets);
 await until(()=>!app.resources().rooms,grace+5000);
 assert.equal(app.resources().addresses,0);
 report();
}catch(err){stats.errors++;failure=err;report();throw err}
finally{clearInterval(log);await app.shutdown()}
