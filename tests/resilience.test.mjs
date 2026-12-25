import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createService} from '../server.mjs';

const options={timeout:6000};
async function setup(t,count=2,dice=[.01,.2,.01,.2,.01,.2,.01,.2],timeLimitMs,deckFirst=.99){
 let now=0;
 const queue=[];
 const server=createService(()=>queue.shift()??.99,()=>now);
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const host='127.0.0.1:'+server.address().port;
 const sockets=[],players=[];
 t.after(async()=>{
  sockets.forEach(ws=>ws.terminate());
  await new Promise(resolve=>server.close(resolve));
 });
 async function connect(){
  const ws=new WebSocket('ws://'+host+'/ws',{origin:'http://'+host});
  sockets.push(ws);
  const messages=[];
  let notify;
  ws.on('message',raw=>{
   const m=JSON.parse(raw);
   if(m.type!=='session')assert.doesNotMatch(raw.toString(),/"(deck|discard|token|secret|sessionId)"\s*:/i);
   messages.push(m);notify?.();
  });
  await once(ws,'open');
  return {ws,send:x=>ws.send(JSON.stringify(x)),async read(type,filter=()=>true){
   while(true){
    const i=messages.findIndex(m=>m.type===type&&filter(m));
    if(i!==-1)return messages.splice(i,1)[0];
    await new Promise(r=>notify=r);
   }
  }};
 }
 let code;
 for(let i=0;i<count;i++){
  const p=await connect();
  p.send({resumable:true,name:'P'+i,...(i?{type:'join',code}:{type:'create',map:'tr',market:true,timeLimitMs})});
  p.session=await p.read('session');code=p.session.code;
  assert.match(p.session.token,/^[a-f0-9]{64}$/);
  players.push(p);
 }
 async function start(manual=false){
  queue.length=0;
  queue.push(deckFirst,...Array(10).fill(.99),...players.flatMap((_,i)=>[.99-i/6,.99-i/6]),...dice);
  for(const p of players)p.send({type:'ready',ready:true});
  await players[0].read('lobby',m=>m.players.length===players.length&&m.players.every(x=>x.ready));
  players[0].send({type:'start'});
  const first=await Promise.all(players.map(p=>p.read('snapshot',m=>m.state.version===0)));
  if(manual)return first;
  let s=first[0];
  for(const p of players)s=await move(players,s,'startRoll');
  return first.map(item=>({...s,seat:item.seat}));
 }
 async function resume(session){
  const p=await connect();
  p.send({...session,type:'resume'});
  return p;
 }
 async function reconnect(i,state){
  const old=players[i];
  const p=await resume(old.session);
  p.session=await p.read('session');
  assert.notEqual(old.session.token,p.session.token);
  const snapshot=await p.read('snapshot');
  assert.equal(snapshot.seat,i);
  assert.deepEqual(snapshot.state,state);
  players[i]=p;
  return snapshot;
 }
 return {players,start,connect,resume,reconnect,set:ms=>now=ms};
}
const command=(s,type,extra={})=>({gameId:s.gameId,expectedVersion:s.state.version,
 requestId:'command-'+s.state.version,action:{type,...extra}});
async function move(players,s,type,extra={}){
 if(type==='accept')extra={offerId:s.state.offers[0].id};
 const actor=type==='accept'?s.state.offers[0].to:s.state.auction?.next??s.state.active;
 players[actor].send(command(s,type,extra));
 const ack=await players[actor].read('ack');
 const snapshots=await Promise.all(players.filter(p=>p.ws.readyState===1).map(p=>p.read('snapshot',m=>m.state.version===ack.version)));
 for(const item of snapshots)assert.deepEqual(item.state,snapshots[0].state);
 return snapshots[0];
}
test('Başlangıçta kopma, maç süresinde geri dönüş ve rövanş sıfırlaması',options,async t=>{
 const {players,start,reconnect,set}=await setup(t,2,undefined,1000);
 let [s]=await start(true);
 s=await move(players,s,'startRoll');
 assert.equal(s.deadline,null);
 set(5000);
 s=await reconnect(0,s.state);
 assert.deepEqual(s.state.startDice,[[6,6],[]]);
 s=await move(players,s,'startRoll');
 assert.equal(s.state.startedAtMs,5000);
 players[1].ws.terminate();
 await players[0].read('presence',m=>!m.online[1]);
 set(6500);
 s=await reconnect(1,s.state);
 assert.equal(s.deadline,35000);
 for(const type of ['roll','buy','end','roll','end'])s=await move(players,s,type);
 assert.equal(s.state.result.reason,'timeLimit');
 players[0].send({type:'rematch',gameId:s.gameId});
 await players[0].read('lobby',m=>m.players.length===2&&m.players.every(p=>!p.ready));
 const [fresh]=await start(true);
 assert.notEqual(fresh.gameId,s.gameId);
 assert.equal(fresh.state.startedAtMs,null);
 assert.equal(fresh.state.phase,'opening');
 assert.deepEqual(fresh.state.startDice,[[],[]]);
 assert.equal(fresh.state.timeLimitMs,1000);
});

test('Altı oyuncu, lobi sahibi ayrılır, yeni sahip başlatır',options,async t=>{
 const {players,start}=await setup(t,6);
 const host=players.shift();host.send({type:'leave'});
 const lobby=await players[0].read('lobby',m=>m.players.length===5&&m.index===0);
 assert.equal(lobby.players[0].name,'P1');
 assert.equal((await start()).length,5);
});
test('Altı koltukta eski soket ve eski token geçersiz, yeni bağlantı aynı oyuncu',options,async t=>{
 const {players,start,reconnect,resume}=await setup(t,6);
 const [s]=await start(),old=players[0];
 const closed=once(old.ws,'close');
 await reconnect(0,s.state);
 assert.equal((await closed)[0],4001);
 old.send(command(s,'roll'));
 const stale=await resume(old.session);
 assert.equal((await stale.read('error')).code,'SESSION');
 const after=await move(players,s,'roll');
 assert.equal(after.state.version,7);
 assert.equal(after.state.players.length,6);
});
test('Ticaret, kira borcu ve müzayede sırasında koltuk, işlem ve süre korunur',options,async t=>{
 const {players,start,reconnect,set}=await setup(t,2,[.01,.2,.01,.7,.01,.2,.01,.2]);
 let [s]=await start();
 async function interrupt(i,phase){
  assert.equal(s.state.phase,phase);
  players[i].ws.terminate();
  await players[1-i].read('presence',m=>!m.online[i]);
  const next=await reconnect(i,s.state);
  assert.equal(next.deadline,s.deadline);
 }
 s=await move(players,s,'roll');s=await move(players,s,'buy');
 set(5000);
 s=await move(players,s,'offer',{trade:{to:1,give:[],take:[],giveCash:1410,takeCash:0}});
 await interrupt(1,'manage');
 set(10000);
 s=await move(players,s,'accept');assert.equal(s.deadline,60000);
 assert.deepEqual(s.state.stats.map(row=>row.trades),[1,1]);
 for(const type of ['end','roll','buy','end','roll'])s=await move(players,s,type);
 await interrupt(0,'debt');
 assert.equal(s.deadline,null);
 s=await move(players,s,'mortgage',{tile:3});
 for(const type of ['end','roll','auction'])s=await move(players,s,type);
 await interrupt(1,'auction');
 s=await move(players,s,'bid',{amount:1});s=await move(players,s,'pass');
 assert.equal(s.state.phase,'manage');
});
test('Kısmi ipotek ve açık borç yeniden bağlanmada korunur',options,async t=>{
 const {players,start,set,reconnect}=await setup(t,2,[.01,.2,.01,.7,.01,.4],1000,.35);
 let [s]=await start();
 for(const type of ['roll','buy'])s=await move(players,s,type);
 s=await move(players,s,'offer',{trade:{to:1,give:[],take:[],giveCash:1410,takeCash:0}});
 for(const type of ['accept','end','roll','buy','end','roll'])s=await move(players,s,type);
 assert.equal(s.state.debt.amount,80);
 s=await move(players,s,'mortgage',{tile:3});
 assert.equal(s.deadline,null);assert.equal(s.state.players[0].cash,45);
 set(100000);
 players[0].ws.terminate();await players[1].read('presence',m=>!m.online[0]);
 set(101000);
 s=await reconnect(0,s.state);
 assert.ok(s.state.assets[3].mortgaged);
 assert.equal(s.state.phase,'debt');assert.equal(s.deadline,null);
 s=await move(players,s,'bankrupt');
 assert.equal(s.state.result.reason,'lastPlayer');assert.equal(s.state.winner,1);
});
test('Tüm oyuncular 180 saniye çevrimdışı kalınca oda kapanır',options,async t=>{
 const {players,start,set,resume}=await setup(t);
 await start();
 await Promise.all(players.map(p=>{const closed=once(p.ws,'close');p.ws.close();return closed}));
 await new Promise(r=>setTimeout(r,30));set(180000);
 const expired=await resume(players[0].session);
 assert.equal((await expired.read('error')).code,'SESSION');
});
test('Kopuk koltuk otomatik oynar, 180 saniyede çekilir, rövanş eski maçı reddeder',options,async t=>{
 const {players,start,set,connect}=await setup(t);
 let [s]=await start();
 const [a,b]=players;
 b.ws.terminate();await a.read('presence',m=>!m.online[1]);
 for(const type of ['roll','buy','end'])s=await move(players,s,type);
 async function expire(){
  set(s.deadline);
  a.send(command(s,'roll'));
  s=await a.read('snapshot',m=>m.state.version===s.state.version+1);
  assert.equal((await a.read('error')).code,'EXPIRED');
 }
 await expire(); // roll, lands on owned tile
 await expire(); // end
 for(const type of ['roll','buy','end'])s=await move(players,s,type);
 set(180000);a.send({type:'ping'});
 const result=await a.read('snapshot',m=>m.state.phase==='finished');
 assert.equal(result.state.winner,0);
 a.send({type:'rematch',gameId:s.gameId});
 await a.read('lobby',m=>m.players.length===1&&!m.players[0].ready);
 const c=await connect();
 c.send({type:'join',code:a.session.code,name:'P2'});
 await c.read('lobby');players[1]=c;
 const [fresh]=await start();
 assert.notEqual(fresh.gameId,s.gameId);
 assert.equal(fresh.state.players[0].cash,1500);
 assert.ok(fresh.state.stats.every(row=>Object.values(row).every(value=>value===0)));
 assert.ok(fresh.state.assets.every(asset=>asset.owner===null));
 a.send(command(result,'roll'));assert.equal((await a.read('error')).code,'WRONG_GAME');
 if(fresh.seat!==0)players.reverse();
 assert.equal((await move(players,fresh,'roll')).state.version,3);
});
test('Geçersiz mesaj, sistem olayı, hız ve 8 KiB sınırı',options,async t=>{
 const {players,start,connect}=await setup(t);
 const [s]=await start(),a=players[0];
 a.ws.send('{');assert.equal((await a.read('error')).code,'BAD_REQUEST');
 a.send(command(s,'withdraw'));assert.equal((await a.read('error')).code,'BAD_REQUEST');
 const large=await connect(),close=once(large.ws,'close');
 large.ws.send('x'.repeat(8193));assert.equal((await close)[0],1009);
 const limit=once(a.ws,'close');
 for(let i=0;i<41;i++)a.send({});
 assert.equal((await limit)[0],4003);
});
test('Üretim sunucusu test zarı ve özel saat kabul etmez',()=>{
 const prev=process.env.NODE_ENV;
 try{
  process.env.NODE_ENV='production';
  assert.throws(()=>createService(()=>0),/disabled/);
  assert.throws(()=>createService(undefined,()=>0),/disabled/);
 }finally{if(prev===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=prev}
});

test('Oda deneme sınırı bağlantılar arasında paylaşılır',options,async t=>{
 const {connect}=await setup(t);
 for(let i=0;i<3;i++){
  const p=await connect();
  for(let n=0;n<29;n++){
   p.send({type:'join',code:'INVALID',name:'Test'});
   assert.equal((await p.read('error')).code,'UNAVAILABLE');
  }
 }
 const last=await connect();
 last.send({type:'join',code:'INVALID',name:'Test'});
 await last.read('error');
 const closed=once(last.ws,'close');
 last.send({type:'join',code:'INVALID',name:'Test'});
 assert.equal((await closed)[0],4003);
});

test('Aktif oda sürerken 180 saniyede eski oturum kapanır',options,async t=>{
 const {players,start,set,resume}=await setup(t);
 await start();
 players[0].ws.terminate();
 const status=await players[1].read('presence',m=>!m.online[0]);
 assert.equal(status.host,1);
 set(180000);
 const expired=await resume(players[0].session);
 assert.equal((await expired.read('error')).code,'SESSION');
 players[1].send({type:'ping'});
 await players[1].read('pong');
});

test('Açık ayrılma anında uygulanır, geçici kopuşta son saniyede dönüş mümkündür',options,async t=>{
 const {players,start,set,reconnect}=await setup(t,3);
 const [s]=await start(true);
 players[0].ws.terminate();
 await players[1].read('presence',m=>!m.online[0]);
 set(179999);
 await reconnect(0,s.state);
 players[0].send({type:'leave'});
 const next=await players[1].read('snapshot',m=>m.state.players[0].out);
 assert.deepEqual(next.state.order,[1,2]);assert.equal(next.state.active,1);
});
test('Sohbet, tepki, spam sınırı ve gerçek bağlantı üzerinden AFK oylaması',options,async t=>{
 const {players,start,set}=await setup(t);
 const [s]=await start(true),[a,b]=players;
 for(const msg of [{type:'reaction',text:'x'},{type:'chat',text:'x'.repeat(181)},{type:'chat',text:'abc',seat:1}]){
  a.send(msg);assert.equal((await a.read('error')).code,'CHAT');
 }
 const vote={type:'vote',target:0,epoch:0,gameId:s.gameId};
 b.send(vote);assert.equal((await b.read('error')).code,'VOTE');
 set(119999);
 for(let i=0;i<5;i++)a.send(i?{type:'chat',text:'Merhaba'}:{type:'reaction',text:'👍'});
 const lines=(await b.read('chat',m=>m.chat.length===5)).chat;
 assert.equal(lines[0].name,'P0');assert.equal(lines[0].text,'👍');
 a.send({type:'chat',text:'fazla'});assert.equal((await a.read('error')).code,'CHAT');
 set(120000);b.send(vote);
 const result=await b.read('snapshot',m=>m.state.phase==='finished');
 assert.equal(result.state.result.reason,'cancelled');
});

test('Kalıcı ayrılmada kira borcu bir kez tahsil edilir ve mülk bankaya döner',options,async t=>{
 const {players,start}=await setup(t,2,[.01,.2,.01,.7,.01,.2]);
 let [s]=await start();
 for(const type of ['roll','buy'])s=await move(players,s,type);
 s=await move(players,s,'offer',{trade:{to:1,give:[],take:[],giveCash:1410,takeCash:0}});
 for(const type of ['accept','end','roll','buy','end','roll'])s=await move(players,s,type);
 assert.equal(s.state.phase,'debt');
 const {creditor,amount}=s.state.debt;
 assert.equal(creditor,1);
 players[0].send({type:'leave'});
 const {state}=await players[1].read('snapshot',m=>m.state.phase==='finished');
 assert.equal(state.players[1].cash,s.state.players[1].cash+amount);
 assert.equal(state.stats[1].rentIn,amount);
 assert.equal(state.debt,null);
 assert.equal(state.assets[3].owner,null);
 assert.equal(state.winner,1);
});

test('Müzayede lideri ayrıldığında bağlayıcı teklif kapanışta bir kez ödenir',options,async t=>{
 const {players,start}=await setup(t,3);
 let [s]=await start();
 for(const type of ['roll','auction'])s=await move(players,s,type);
 s=await move(players,s,'bid',{amount:75});
 assert.equal(s.state.auction.leader,0);
 players[0].send({type:'leave'});
 await players[1].read('presence',m=>!m.online[0]);
 if(players[0].ws.readyState!==WebSocket.CLOSED)await once(players[0].ws,'close');
 for(const type of ['pass','pass'])s=await move(players,s,type);
 assert.equal(s.state.assets[3].owner,0);
 const {state}=await players[1].read('snapshot',m=>m.state.players[0].out);
 assert.equal(state.players[0].cash,1425);
 assert.equal(state.stats[0].auctions,1);
 assert.equal(state.assets[3].owner,null);
 assert.equal(state.active,1);
});
