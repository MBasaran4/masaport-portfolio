import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {once} from 'node:events';
import {WebSocket} from 'ws';
const file=new URL('../src/okey/online.mjs',import.meta.url);
async function rig(t){
 assert.ok(existsSync(file),'Missing online Okey server');
 const {createService}=await import('../server.mjs');
 const s=createService();s.listen(0,'127.0.0.1');await once(s,'listening');
 const origin='http://127.0.0.1:'+s.address().port;
 const active=[];
 t.after(async()=>{active.forEach(a=>a.terminate());await s.shutdown()});
 return async function client(){
  const ws=new WebSocket(origin.replace('http:','ws:')+'/okey-ws',{origin});active.push(ws);
  const items=[],waiters=[];
  ws.on('message',raw=>{
   const m=JSON.parse(raw);
   const i=waiters.findIndex(q=>q.f(m));
   if(i<0)items.push(m);else waiters.splice(i,1)[0].resolve(m);
  });
  await once(ws,'open');
  function read(f){
   const i=items.findIndex(f);if(i>=0)return Promise.resolve(items.splice(i,1)[0]);
   return new Promise((res,rej)=>{
    const q={f,resolve:m=>{clearTimeout(timer);res(m)}};
    const timer=setTimeout(()=>{const i=waiters.indexOf(q);if(i>=0)waiters.splice(i,1);rej(new Error('Message timeout: '+JSON.stringify(items)))},2700);
    waiters.push(q);
   });
  }
  return {ws,send:m=>ws.send(JSON.stringify(m)),read,state:f=>read(m=>m.type==='tileRoom'&&(!f||f(m)))};
 };
}
async function setup(t,mode,n){
 const connect=await rig(t),users=[];
 const host=await connect();users.push(host);host.send({op:'create',mode,n,name:'İlk'});
 const bind=await host.read(x=>x.type==='tileBound');
 for(let i=1;i<n;i++){
  const user=await connect();users.push(user);user.send({op:'join',mode,code:bind.code,name:'Kişi '+i});
  await user.read(x=>x.type==='tileBound');
 }
 for(const user of users)user.send({op:'ready',value:true});
 const ready=await host.state(x=>x.players.every(p=>p?.ready));
 host.send({op:'start',rev:ready.rev});
 const states=await Promise.all(users.map(u=>u.state(x=>x.phase==='playing')));
 return {connect,users,states,bind};
}
test('online 101 hides all opponents and stock, validates turns and rejects a duplicate revision',async t=>{
 const {users,states}=await setup(t,'okey',4);
 for(const [i,x] of states.entries()){
  assert.equal(x.seat,i);assert.ok(x.state.seats[i].hand[0].id!==undefined);
  assert.ok(x.state.seats.every((s,j)=>j===i||s.hand.every(y=>y===null)));
  assert.ok(x.state.stock.every(y=>y===null));
 }
 const h=states[0],id=h.state.seats[0].hand[0].id;
 users[1].send({op:'move',rev:h.rev,action:'discard',id});
 assert.equal((await users[1].read(x=>x.type==='tileError')).code,'TURN');
 users[0].send({op:'move',rev:h.rev,action:'discard',id});
 users[0].send({op:'move',rev:h.rev,action:'discard',id});
 const next=await users[1].state(x=>x.state?.turn===1);assert.equal(next.state.discards[0].at(-1).id,id);
 assert.equal((await users[0].read(x=>x.type==='tileError')).code,'STALE');
 users[1].send({op:'move',rev:next.rev,action:'take',seat:2});
 await users[1].read(x=>x.type==='tileError');
 users[1].send({op:'move',rev:next.rev,action:'take'});
 const picked=await users[1].state(x=>x.rev>next.rev);
 assert.equal(picked.state.side,id);assert.equal(picked.state.discards[0].length,0);
 users[1].send({op:'move',rev:picked.rev,action:'return'});
 const restored=await users[1].state(x=>x.rev>picked.rev);
 assert.equal(restored.state.playable,id);assert.equal(restored.state.discards[0][0].id,id);
 users[1].send({op:'move',rev:restored.rev,action:'draw'});
 const draw=await users[1].state(x=>x.rev>restored.rev&&x.state.phase==='play');
 assert.equal(draw.state.seats[1].hand.length,22);
});
test('online columns share revealed chain but not face-down tiles; reconnect restores the seat',async t=>{
 const {users,states,connect,bind}=await setup(t,'columns',2);
 const x=states[0],i=x.state.turn,next=x.state.current;
 assert.ok(x.state.stock.every(k=>k===null));
 assert.ok(x.state.seats.flat().every(c=>c.closed.every(k=>k===null)));
 users[i].send({op:'move',rev:x.rev,action:'put',column:0});
 const pair=await Promise.all(users.map(u=>u.state(q=>q.rev>x.rev)));
 assert.deepEqual(pair[0].state,pair[1].state);assert.equal(pair[0].state.seats[i][0].open[0].id,next.id);
 const closed=once(users[0].ws,'close');users[0].ws.close(1000);await closed;
 const lost=await users[1].state(q=>q.players[0]?.connected===false&&q.rev>pair[0].rev);
 const again=await connect();again.send({op:'resume',mode:'columns',code:bind.code,token:bind.token});
 const resumed=await again.state(q=>q.rev>lost.rev);
 assert.equal(resumed.seat,0);assert.equal(resumed.state.current.id,pair[0].state.current.id);
});