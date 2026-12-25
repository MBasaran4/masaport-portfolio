import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createService} from '../server.mjs';
import {createGame} from '../dist/engine.js';
import {localGame} from '../dist/game-adapter.js';

async function fixture(t){
 // Seat 1 rolls highest. Both players then land on tile 3.
 const values=[...Array(11).fill(.99),0,0,.99,.99,.01,.2,.01,.2];
 const server=createService(()=>values.shift()??.99);
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 const host='127.0.0.1:'+server.address().port;
 const clients=[];
 t.after(async()=>{
  for(const ws of clients)ws.terminate();
  await new Promise(resolve=>server.close(resolve));
 });
 return async function connect(){
  const ws=new WebSocket('ws://'+host+'/ws',{origin:'http://'+host});
  clients.push(ws);
  const queue=[];
  let wake;
  ws.on('message',raw=>{
   const data=JSON.parse(raw);
   assert.doesNotMatch(raw.toString(),/"(deck|discard|sessionId|token|secret|socket|rng)"\s*:/i);
   if(wake){wake(data);wake=null}else queue.push(data);
  });
  await once(ws,'open');
  return {
   send:data=>ws.send(JSON.stringify(data)),
   async read(type){
    const data=queue.shift()??await new Promise(resolve=>{wake=resolve});
    assert.equal(data.type,type,JSON.stringify(data));
    return data;
   }
  };
 };
}
const create={type:'create',name:'Ada',map:'world',market:true};
const options={timeout:5000};
test('Özel oda, kapasite, isim, hazır ve sahip denetimleri',options,async t=>{
 const connect=await fixture(t),host=await connect(),other=await connect();
 host.send(create);
 const {code}=await host.read('lobby');
 host.send({type:'start'});
 assert.equal((await host.read('error')).code,'NOT_READY');
 const join={type:'join',code,name:'Ada'};
 other.send(join);
 assert.equal((await other.read('error')).code,'DUPLICATE');
 const players=[host];
 for(let i=1;i<=5;i++){
  const p=i===1?other:await connect();
  players.push(p);p.send({...join,name:'P'+i});
  for(const client of players)assert.equal((await client.read('lobby')).players.length,i+1);
 }
 const extra=await connect();
 extra.send({...join,name:'P6'});
 assert.equal((await extra.read('error')).code,'FULL');
 for(const p of players){
  p.send({type:'ready',ready:true});
  for(const client of players)await client.read('lobby');
 }
 other.send({type:'start'});
 assert.equal((await other.read('error')).code,'NOT_READY');
 host.send({type:'start'});
 const starts=await Promise.all(players.map(p=>p.read('snapshot')));
 assert.equal(new Set(starts.map(s=>s.seat)).size,6);
 starts.forEach(({state,seat},i)=>{
  assert.equal(state.players[seat].name,i?'P'+i:'Ada');
  assert.deepEqual(state,starts[0].state);
 });
 extra.send({...join,name:'P6'});
 assert.equal((await extra.read('error')).code,'UNAVAILABLE');
});
test('Karışık koltuklar, komut doğrulama, tek uygulama ve eşzamanlı kira',options,async t=>{
 const connect=await fixture(t),a=await connect(),b=await connect();
 a.send(create);
 const {code}=await a.read('lobby');
 b.send({type:'join',code,name:'Efe',seat:0});
 const both=type=>Promise.all([a.read(type),b.read(type)]);
 await both('lobby');
 for(const p of [a,b]){p.send({type:'ready',ready:true});await both('lobby')}
 a.send({type:'start'});
 const [first,second]=await both('snapshot');
 assert.equal(first.seat,0);assert.equal(second.seat,1);
 const command=(type,expectedVersion)=>({gameId:first.gameId,expectedVersion,requestId:'request-'+expectedVersion,action:{type}});
 await apply(a,command('startRoll',0));
 const ordered=await apply(b,command('startRoll',1));
 assert.deepEqual(ordered.order,[1,0]);
 const roll=command('roll',2);
 async function denied(client,msg,code){
  client.send(msg);assert.equal((await client.read('error')).code,code);
 }
 await denied(a,roll,'ILLEGAL_MOVE');
 await denied(a,{...roll,action:{type:'roll',actor:0}},'BAD_REQUEST');
 await denied(b,{...roll,action:{type:'roll',dice:[1,2]}},'BAD_REQUEST');
 await denied(b,{...roll,gameId:'wrong'},'WRONG_GAME');
 async function apply(client,msg){
  client.send(msg);
  assert.equal((await client.read('ack')).replayed,false);
  const [x,y]=await both('snapshot');
  assert.deepEqual(x.state,y.state);assert.equal(x.state.version,msg.expectedVersion+1);
  return x.state;
 }
 assert.deepEqual((await apply(b,roll)).dice,[1,2]);
 b.send(roll);assert.equal((await b.read('ack')).replayed,true);
 await denied(b,{...roll,action:{type:'buy'}},'ID_REUSE');
 await denied(b,{...roll,requestId:'stale-000'},'STALE_VERSION');
 const bought=await apply(b,command('buy',3));
 assert.equal(bought.assets[3].owner,1);
 await apply(b,command('end',4));
 const rent=await apply(a,command('roll',5));
 assert.ok(rent.players[1].cash>bought.players[1].cash);
 assert.equal(rent.players[1].cash-bought.players[1].cash,1500-rent.players[0].cash);
});

test('Tur sınırı yalnız oda oluştururken belirlenir, yerel ve sunucu sonuçları eşleşir',options,async t=>{
 const connect=await fixture(t),a=await connect(),b=await connect();
 a.send({...create,roundLimit:0});
 assert.equal((await a.read('error')).code,'BAD_REQUEST');
 a.send({...create,roundLimit:1});
 const {code,roundLimit}=await a.read('lobby');
 assert.equal(roundLimit,1);
 const both=type=>Promise.all([a.read(type),b.read(type)]);
 b.send({type:'join',code,name:'Efe'});await both('lobby');
 for(const client of [a,b]){client.send({type:'ready',ready:true});await both('lobby')}
 a.send({type:'start'});
 const [{gameId}]=await both('snapshot');
 const values=[...Array(11).fill(.99),0,0,.99,.99,.01,.2,.01,.2];
 const rng=()=>values.shift();
 const local=localGame(createGame(['Ada','Efe'],'world',true,rng,1),()=>{},rng);
 const message=(type,expectedVersion)=>({gameId,requestId:'request-'+expectedVersion,expectedVersion,action:{type}});
 for(const field of [{roundLimit:5},{winner:1},{netWorth:9999},{result:{winners:[1]}}]){
  b.send({...message('roll',0),action:{type:'roll',...field}});
  assert.equal((await b.read('error')).code,'BAD_REQUEST');
 }
 for(const [i,type] of ['startRoll','startRoll','roll','buy','end','roll','end'].entries()){
  const client=i>=1&&i<=4?b:a;
  client.send(message(type,i));await client.read('ack');
  const [x,y]=await both('snapshot');
  assert.deepEqual(x.state,y.state);
  assert.deepEqual(x.state,local.send({type}).state);
  if(i===6){
   assert.equal(x.deadline,null);
   assert.deepEqual(x.state.result.winners,[1]);
   assert.equal(x.state.result.reason,'roundLimit');
  }
 }
 a.send(message('end',6));assert.equal((await a.read('ack')).replayed,true);
 a.send(message('roll',7));assert.equal((await a.read('error')).code,'ILLEGAL_MOVE');
});
