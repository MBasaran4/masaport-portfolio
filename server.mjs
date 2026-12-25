import {createServer} from 'node:http';
import {isIP,SocketAddress} from 'node:net';
import {randomBytes,randomInt,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {WebSocketServer,WebSocket} from 'ws';
import {createGame,validSettings,validRoundLimit,validTimeLimit} from './dist/engine.js';
import {validPawn,defaultPawn} from './dist/pawns.js';
import {Match,grace} from './match.mjs';
import {createArenaOnline} from './src/auction/online.mjs';
import {tournamentStoreFromEnv} from './src/auction/tournament-store.mjs';
const isMain=!!process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href;
import {createTileOnline} from './src/okey/online.mjs';

const send=(ws,data)=>{
 if(ws?.readyState!==WebSocket.OPEN)return;
 if(ws.bufferedAmount>256*1024)return ws.terminate();
 ws.send(JSON.stringify(data));
};
const maxRooms=24,maxSockets=160;
function address(req,render){
 const peer=req.socket.remoteAddress.replace(/^::ffff:/,'');
 // Only the managed ingress may append a trusted hop. Ignore client prefixes.
 if(!render||!/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$)/.test(peer))return peer;
 const last=req.headers['x-forwarded-for']?.split(',').at(-1).trim();
 if(!last||last.includes('%')||!isIP(last))return peer;
 return new SocketAddress({address:last,family:isIP(last)===6?'ipv6':'ipv4'}).address.replace(/^::ffff:/,'');
}
const fail=(ws,code)=>send(ws,{type:'error',code});
const secureRandom=()=>randomInt(2**32)/2**32;
const fields=(msg,allowed)=>Object.keys(msg).every(k=>allowed.includes(k));
function lobby(room){
 const players=room.members.map(({name,ready,ws,pawn})=>({name,ready,online:!!ws,pawn}));
 room.members.forEach(({ws},index)=>send(ws,{type:'lobby',code:room.code,map:room.map,market:room.market,settings:room.settings,roundLimit:room.roundLimit,timeLimitMs:room.timeLimitMs,index,players,chat:room.chat}));
}
function status(room,now){
 const {gameId,deadline}=room.match;
 const online=[];
 for(const m of room.members)online[m.seat]=!!m.ws;
 const reconnect=online.map(()=>null);
 for(const m of room.members)if(!m.ws&&!m.leaving)reconnect[m.seat]=m.offline+grace;
 const afk=room.match.afk(now);
 room.alerts=JSON.stringify(afk);
 return {gameId,deadline,serverNow:now,online,host:room.members[0].seat,revision:room.revision,reconnect,afk,chat:room.chat};
}
function publish(room,now,move={},only){
 const data={type:'snapshot',state:room.match.state,...status(room,now),...move};
 for(const m of only?[only]:room.members)send(m.ws,{...data,seat:m.seat});
}
function presence(room,now){
 room.revision++;
 const index=room.members.findIndex(m=>m.ws);
 if(index>0)room.members.unshift(...room.members.splice(index,1));
 if(!room.match)return lobby(room);
 const data={type:'presence',...status(room,now)};
 for(const m of room.members)send(m.ws,data);
}
const reactions=['👏','👍','😄','🎲','🤝','😮'];
function communicate(room,member,msg,now){
 const value=msg.text;
 if(!fields(msg,['type','text'])||typeof value!=='string'||!value.trim()||value.length>180||
    /[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(value)||
    (msg.type==='reaction'&&!reactions.includes(value))||
    !allowed(member.chatBudget??={},now,5,5000))return fail(member.ws,'CHAT');
 room.chat.push({name:member.name,text:value.trim()});
 if(room.chat.length>25)room.chat.shift();
 for(const m of room.members)send(m.ws,{type:'chat',chat:room.chat});
}
function allowed(bucket,now,max,period){
 if(!bucket.until||now>=bucket.until){bucket.until=now+period;bucket.count=0}
 return ++bucket.count<=max;
}

export function createService(rng=secureRandom,clock=()=>performance.now(),arenaDelayScale=1,options={}){
 if(process.env.NODE_ENV==='production'&&arguments.length)throw Error('Test injection disabled');
 const rooms=new Map(),addresses=new Map();
 const arena=createArenaOnline(rng,arenaDelayScale,options.tournamentStore??(isMain?tournamentStoreFromEnv():null));
 const tiles=createTileOnline(rng);
 const render=process.env.NODE_ENV==='production'&&process.env.RENDER==='true';
 const external=render?new URL(process.env.RENDER_EXTERNAL_URL):null;
 if(external&&external.protocol!=='https:')throw Error('HTTPS origin required');
 let stopping=false,shutdown;
 const html=readFileSync(new URL('./MasaPort.html',import.meta.url));
 const auctionHtml=readFileSync(new URL('./Auction-Arena.html',import.meta.url));
 const tilePages=new Map(['/Okey.html','/Japon-Okeyi.html'].map(path=>[path,new URL('.'+path,import.meta.url)]));
 const server=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  if(stopping){res.writeHead(503).end();return}
  if(req.url==='/health'&&['GET','HEAD'].includes(req.method)){
   res.writeHead(200,{'Content-Type':'application/json'}).end('{"ok":true}');return;
  }
  const path=req.url.split('?')[0];
  if(req.method!=='GET'||!['/','/MasaPort.html','/Property-Empire.html','/Auction-Arena.html','/Okey.html','/Japon-Okeyi.html'].includes(path)){
   res.writeHead(404).end();return;
  }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(path==='/Auction-Arena.html'?auctionHtml:tilePages.has(path)?readFileSync(tilePages.get(path)):html);
 });
 const sockets=new WebSocketServer({noServer:true,maxPayload:8192,perMessageDeflate:false});
 // Local test counters. Never expose them on /health.
 server.resources=()=>({rooms:rooms.size,sockets:sockets.clients.size,addresses:addresses.size});
 server.shutdown=()=>{
  if(stopping)return shutdown;
  stopping=true;
  const arenaClosed=arena.shutdown();tiles.shutdown();
  clearInterval(sweep);clearInterval(heartbeat);
  const httpClosed=new Promise(resolve=>server.close(resolve));
  const socketsClosed=new Promise(resolve=>sockets.close(resolve));
  for(const ws of sockets.clients)ws.close(1012);
  for(const room of rooms.values())dispose(room);
  const force=setTimeout(()=>{
   for(const ws of sockets.clients)ws.terminate();
   server.closeAllConnections();
  },5000);
  force.unref();
  shutdown=Promise.all([httpClosed,socketsClosed,arenaClosed]).then(()=>clearTimeout(force));
  return shutdown;
 };
 function dispose(room){
  rooms.delete(room.code);
  clearTimeout(room.timer);
  for(const m of room.members){m.token=null;m.ws?.close(4002);m.ws=null}
  room.match=null;
 }
 function maintain(room,now){
  if(!room.members.length||room.members.every(m=>!m.ws&&now-m.offline>=grace)||
     (room.match?.finishedAt!==undefined&&now-room.match.finishedAt>=300_000)){
   dispose(room);return false;
  }
  if(!room.match){
   const count=room.members.length;
   room.members=room.members.filter(m=>m.ws||now-m.offline<grace);
   if(count!==room.members.length)presence(room,now);
  }else room.match.departures(now);
  return true;
 }
 function arm(room){
  clearTimeout(room.timer);
  const match=room.match;
  if(match.deadline===null)return;
  const generation=match.generation;
  room.timer=setTimeout(()=>{
   if(room.match!==match||generation!==match.generation)return;
   const now=clock();
   if(!maintain(room,now))return;
   if(!match.expire(now,generation))arm(room);
   match.departures(now);
  },Math.max(1,Math.ceil(match.deadline-clock())));
  room.timer.unref();
 }
 function start(room){
  const state=createGame(room.members.map(m=>m.name),room.map,room.settings??room.market,rng,room.roundLimit,room.timeLimitMs,room.members.map(m=>m.pawn));
  for(const m of room.members){
   m.seat=state.players.find(p=>p.name===m.name).id;
   m.leaving=false;m.ready=false;
  }
  room.match=new Match(randomUUID(),state,room.members,rng,clock(),move=>{
   publish(room,clock(),move);
   arm(room);
  });
  publish(room,clock());arm(room);
 }
 const sweep=setInterval(()=>{
  const now=clock();
  for(const room of rooms.values()){
   if(!maintain(room,now)||!room.match)continue;
   room.match.expire(now,room.match.generation);
   if(room.alerts!==JSON.stringify(room.match.afk(now)))presence(room,now);
  }
  for(const [ip,b] of addresses)if(now>=b.until)addresses.delete(ip);
 },1000);
 const heartbeat=setInterval(()=>{
  for(const ws of sockets.clients){
   if(!ws.alive||(!ws.joined&&clock()-ws.opened>=30_000))ws.terminate();
   else{ws.alive=false;ws.ping()}
  }
 },15000);
 sweep.unref();heartbeat.unref();
 server.on('close',()=>{
  addresses.clear();
  clearInterval(sweep);clearInterval(heartbeat);
  for(const room of rooms.values())dispose(room);
 });
 server.on('upgrade',(req,socket,head)=>{
  const host=req.headers.host;
  const sameOrigin=external?host===external.host&&req.headers.origin===external.origin:
   req.headers.origin==='http://'+host||req.headers.origin==='https://'+host;
  const isArena=req.url==='/arena-ws',isTile=req.url==='/okey-ws';
  if(stopping||sockets.clients.size+arena.count()+tiles.count()>=maxSockets||(!isArena&&!isTile&&req.url!=='/ws')||!host||!sameOrigin){
   socket.destroy();return;
  }
  const ip=address(req,render);
  if(addresses.size>=2048&&!addresses.has(ip)){socket.destroy();return}
  const budget=addresses.get(ip)??{};
  if(!allowed(budget,clock(),60,60_000)){socket.destroy();return}
  addresses.set(ip,budget);
  if(isArena){arena.upgrade(req,socket,head);return;}
  if(isTile){tiles.upgrade(req,socket,head);return;}
  sockets.handleUpgrade(req,socket,head,ws=>sockets.emit('connection',ws,budget));
 });
 sockets.on('connection',(ws,budget)=>{
  let room,member;
  const messages={};
  ws.opened=clock();ws.alive=true;
  ws.on('pong',()=>{ws.alive=true});
  function bind(resumable){
   const previous=member.ws;
   member.ws=ws;member.offline=null;ws.joined=true;
   previous?.close(4001);
   if(resumable){
    member.token=randomBytes(32).toString('hex');
    send(ws,{type:'session',code:room.code,token:member.token});
   }
   presence(room,clock());
   if(room.match)publish(room,clock(),{},member);
  }
  function leave(explicit=false){
   if(!room||member.ws!==ws)return;
   const now=clock();
   room.match?.track(now);
   member.ws=null;member.offline=now;member.ready=false;
   if(explicit){member.token=null;member.leaving=true}
   if(!room.match&&!member.token)room.members.splice(room.members.indexOf(member),1);
   if(maintain(room,now))presence(room,now);
  }
  ws.on('error',()=>ws.terminate());
  ws.on('close',()=>leave());
  ws.on('message',(raw,binary)=>{
   const now=clock();
   if(stopping||ws.readyState!==WebSocket.OPEN||room&&member.ws!==ws)return;
   if(!allowed(messages,now,40,5000))return ws.close(4003);
   let msg;
   try{msg=JSON.parse(raw.toString())}catch{return fail(ws,'BAD_REQUEST')}
   if(binary||!msg||typeof msg!=='object'||Array.isArray(msg))return fail(ws,'BAD_REQUEST');
   if(!room){
    budget.entries??={};
    if(!allowed(budget.entries,now,90,60_000))return ws.close(4003);
    if('resumable' in msg&&typeof msg.resumable!=='boolean')return fail(ws,'BAD_REQUEST');
    if(msg.type==='resume'){
     const target=rooms.get(msg.code);
     if(!target||!fields(msg,['type','code','token'])||typeof msg.token!=='string'||!maintain(target,now))return fail(ws,'SESSION');
     const found=target.members.find(m=>m.token===msg.token);
     if(!found||found.leaving||(!found.ws&&now-found.offline>=grace))return fail(ws,'SESSION');
     room=target;member=found;
     if(room.match?.expire(now,room.match.generation))room.match.departures(now);
     return bind(true);
    }
    const name=typeof msg.name==='string'?msg.name.trim():'';
    if(name.length<2||name.length>24||/[\x00-\x1f]/.test(name))return fail(ws,'NAME');
    if(msg.type==='create'){
     if(rooms.size>=maxRooms)return fail(ws,'CAPACITY');
     if(!fields(msg,['type','name','map','market','settings','resumable','roundLimit','timeLimitMs'])||
        (msg.timeLimitMs!==undefined&&(!validTimeLimit(msg.timeLimitMs)||msg.roundLimit!==undefined))||
        (msg.roundLimit!==undefined&&!validRoundLimit(msg.roundLimit))||!['tr','world'].includes(msg.map)||
        (msg.settings===undefined?typeof msg.market!=='boolean':!validSettings(msg.settings)||msg.market!==undefined||msg.timeLimitMs!==undefined||msg.roundLimit!==undefined))return fail(ws,'BAD_REQUEST');
     let code;
     do{code=randomBytes(4).toString('hex').toUpperCase()}while(rooms.has(code));
     room={code,map:msg.map,settings:msg.settings,market:msg.market,roundLimit:msg.roundLimit,timeLimitMs:msg.timeLimitMs,members:[],revision:0,chat:[]};
     rooms.set(code,room);
    }else if(msg.type==='join'){
     // Legacy clients may send seat. Never use it to assign identity.
     if(!fields(msg,['type','name','code','resumable','seat']))return fail(ws,'BAD_REQUEST');
     const target=rooms.get(msg.code);
     if(!target||!maintain(target,now)||target.match)return fail(ws,'UNAVAILABLE');
     if(target.members.length>=6)return fail(ws,'FULL');
     if(target.members.some(m=>m.name===name))return fail(ws,'DUPLICATE');
     room=target;
    }else return fail(ws,'BAD_REQUEST');
    member={name,ready:false,pawn:defaultPawn(room.members.length)};
    room.members.push(member);
    return bind(msg.resumable===true);
   }
   if(!maintain(room,now))return;
   if(msg.type==='ping'&&fields(msg,['type']))return send(ws,{type:'pong'});
   if(msg.type==='leave'&&fields(msg,['type'])){leave(true);return ws.close()}
   if(msg.type==='chat'||msg.type==='reaction')return communicate(room,member,msg,now);
   if(msg.type==='vote'){
    const match=room.match;
    if(!match||msg.gameId!==match.gameId||!fields(msg,['type','target','gameId','epoch'])||
       match.expire(now,match.generation)||!match.vote(member,msg.target,msg.epoch,now))return fail(ws,'VOTE');
    const removed=room.members.find(m=>m.seat===msg.target);
    if(removed.leaving){removed.token=null;removed.ws?.close(4002)}
    return presence(room,now);
   }
   if(!room.match){
    if(msg.type==='pawn'){if(!fields(msg,['type','model'])||!validPawn(msg.model))return fail(ws,'PAWN');if(member.pawn!==msg.model){member.pawn=msg.model;member.ready=false;}return lobby(room);}
    if(msg.type==='ready'&&typeof msg.ready==='boolean'&&fields(msg,['type','ready'])){member.ready=msg.ready;return lobby(room)}
    if(msg.type!=='start'||!fields(msg,['type'])||member!==room.members[0]||room.members.length<2||room.members.some(m=>!m.ready||!m.ws))
     return fail(ws,'NOT_READY');
    return start(room);
   }
   if(msg.type==='rematch'&&fields(msg,['type','gameId'])&&msg.gameId===room.match.gameId&&room.match.state.phase==='finished'){
    clearTimeout(room.timer);room.match=null;
    room.members=room.members.filter(m=>m.ws);
    return lobby(room);
   }
   room.match.command(member,msg,now,receipt=>send(ws,{type:receipt.ok?'ack':'error',...receipt}));
  });
 });
 return server;
}

if(isMain){
 const port=Number(process.env.PORT||3000);
 const host=process.env.NODE_ENV==='production'?'0.0.0.0':process.env.PE_HOST||'127.0.0.1';
 const service=createService();
 service.listen(port,host,()=>console.log('MasaPort',host,service.address().port));
 for(const signal of ['SIGTERM','SIGINT'])process.on(signal,service.shutdown);
}
