import {WebSocketServer,WebSocket} from 'ws';
import {randomBytes} from 'node:crypto';
import {make101,makeColumn,putColumn,passColumn,stock101,take101,return101,lay101,discard101,extend101} from './core.mjs';

const RECONNECT_MS=180000,IDLE_MS=45*60000,MAX_ROOMS=24;
const codePattern=/^[A-F0-9]{8}$/,tokenPattern=/^[a-f0-9]{48}$/;
const id=n=>Number.isSafeInteger(n)&&n>=0&&n<=105;
const only=(m,keys)=>Object.keys(m).every(k=>keys.includes(k));
const send=(ws,data)=>{
 if(ws?.readyState!==WebSocket.OPEN)return;
 if(ws.bufferedAmount>256000)return ws.terminate();
 ws.send(JSON.stringify(data));
};
const failure=(ws,code,message)=>send(ws,{type:'tileError',code,message});
const hidden=a=>Array(a.length).fill(null);
const live=m=>m?.ws?.readyState===WebSocket.OPEN;

// Construct an allowlisted view; never serialize the authoritative state directly.
export function tileView(s,mode,seat){
 if(mode==='columns')return {
  seats:s.seats.map(row=>row.map(c=>({n:c.n,open:c.open,closed:hidden(c.closed)}))),
  stock:hidden(s.stock),current:s.current,turn:s.turn,rows:s.rows,passes:s.passes,rescues:s.rescues,moves:s.moves,log:s.log,end:s.end
 };
 return {
  seats:s.seats.map((p,i)=>({open:p.open,hand:i===seat?p.hand:hidden(p.hand)})),
  stock:hidden(s.stock),indicator:s.indicator,joker:s.joker,discards:s.discards.map(pile=>pile.slice(-1)),playable:s.turn===seat?s.playable:null,table:s.table,
  side:s.turn===seat?s.side:null,turn:s.turn,phase:s.phase,log:s.log.map(line=>line.replace(/ (?:okey|\d+) attı\.$/," taş attı.")),end:s.end
 };
}
function apply(r,m){
 const s=r.game;
 const keys=['op','rev','action'];
 if(r.mode==='columns'){
  if(m.action==='pass'&&only(m,keys))return passColumn(s);
  if(m.action==='put'&&only(m,[...keys,'column'])&&Number.isInteger(m.column)&&m.column>=0&&m.column<6)return putColumn(s,m.column);
 }else{
  if(m.action==='draw'&&only(m,keys))return stock101(s);
  if(m.action==='take'&&only(m,keys))return take101(s);
  if(m.action==='return'&&only(m,keys))return return101(s);
  if(m.action==='discard'&&only(m,[...keys,'id'])&&id(m.id))return discard101(s,m.id);
  if(m.action==='extend'&&only(m,[...keys,'index','id','variant'])&&id(m.id)&&Number.isInteger(m.index)&&m.index>=0&&m.index<s.table.length&&Number.isInteger(m.variant)&&m.variant>=0&&m.variant<4)
   return extend101(s,m.index,m.id,m.variant);
  if(m.action==='lay'&&only(m,[...keys,'groups','kind'])&&['pairs','meld'].includes(m.kind)&&Array.isArray(m.groups)&&m.groups.length>=1&&m.groups.length<=11&&
   m.groups.every(a=>Array.isArray(a)&&a.length>=2&&a.length<=13&&a.every(id))&&m.groups.flat().length<=22)return lay101(s,m.groups,m.kind);
 }
 return 'Geçersiz hamle.';
}
const validMode=m=>m==='okey'||m==='columns';
function nameFor(raw,i){
 if(typeof raw!=='string'||raw.length>72)return 'Oyuncu '+(i+1);
 return Array.from(raw.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu,'').trim().replace(/\s+/g,' ')).slice(0,24).join('')||'Oyuncu '+(i+1);
}
export function createTileOnline(rng,now=Date.now){
 const wsServer=new WebSocketServer({noServer:true,maxPayload:4096,perMessageDeflate:false});
 const rooms=new Map();
 function snapshot(r,seat){
  const members=r.members;
  return {type:'tileRoom',mode:r.mode,code:r.code,seat,host:r.host,rev:r.rev,phase:r.game?(r.game.end?'finished':'playing'):'waiting',
   players:members.map(m=>m?{name:m.name,ready:m.ready,connected:!!live(m)}:null),
   paused:!!r.game&&!r.game.end&&members.some(m=>!live(m)),
   state:r.game?tileView(r.game,r.mode,seat):null};
 }
 function publish(r,receipt=null){
  r.rev++;
  r.members.forEach((m,i)=>send(m?.ws,{...snapshot(r,i),...(receipt?.seat===i?{receipt:receipt.action}:{})}));
 }
 function closeRoom(r,message){
  if(!rooms.delete(r.code))return;
  for(const m of r.members)if(m?.ws){send(m.ws,{type:'tileClosed',message});m.ws.close(1000)}
 }
 function leaveLobby(r,i){
  r.members[i]=null;
  if(!r.members.some(Boolean)){closeRoom(r,'Oda kapandı.');return}
  if(r.host===i)r.host=r.members.findIndex(Boolean);
  publish(r);
 }
 function sweep(){
  const time=now();
  for(const r of rooms.values()){
   if(time-r.touched>=IDLE_MS){closeRoom(r,'Oda uzun süre kullanılmadığı için kapandı.');continue}
   for(let i=0;i<r.members.length;i++){
    const m=r.members[i];if(!m||live(m)||time-m.offline<RECONNECT_MS)continue;
    if(r.game){closeRoom(r,'Bir oyuncu geri dönmediği için masa kapandı.');break}
    leaveLobby(r,i);
   }
  }
 }
 const timer=setInterval(sweep,5000);timer.unref();
 const heartbeat=setInterval(()=>{
  for(const ws of wsServer.clients){
   if(!ws.alive||(!ws.bound&&now()-ws.opened>=30000))ws.terminate();
   else{ws.alive=false;ws.ping()}
  }
 },15000);heartbeat.unref();
 wsServer.on('connection',ws=>{
  let room=null,seat=-1,lim={at:0,n:0};
  ws.opened=now();ws.alive=true;
  ws.on('pong',()=>{ws.alive=true});
  ws.on('error',()=>{});
  const bind=(r,i)=>{
   room=r;seat=i;const member=r.members[i],old=member.ws;
   member.ws=ws;member.offline=0;ws.bound=true;
   if(old&&old!==ws)old.close(4003);
   send(ws,{type:'tileBound',mode:r.mode,code:r.code,seat:i,token:member.token});
   publish(r);
  };
  ws.on('message',(raw,binary)=>{
   if(binary)return failure(ws,'INVALID');
   const time=now();
   if(time-lim.at>=10000){lim={at:time,n:0}}
   if(++lim.n>90){ws.close(1008);return}
   let m;try{m=JSON.parse(raw.toString())}catch{return failure(ws,'INVALID')}
   if(!m||Array.isArray(m)||typeof m!=='object'||typeof m.op!=='string')return failure(ws,'INVALID');
   if(!room){
    sweep();
    if(!validMode(m.mode))return failure(ws,'INVALID');
    if(m.op==='create'){
     if(!only(m,['op','mode','n','name'])||!(m.mode==='okey'?m.n===4:[2,3,4].includes(m.n)))return failure(ws,'INVALID');
     if(rooms.size>=MAX_ROOMS)return failure(ws,'CAPACITY');
     let code;do{code=randomBytes(4).toString('hex').toUpperCase()}while(rooms.has(code));
     const r={code,mode:m.mode,host:0,rev:0,game:null,members:Array(m.n).fill(null),touched:time};
     r.members[0]={name:nameFor(m.name,0),token:randomBytes(24).toString('hex'),ready:false,ws:null,offline:0};
     rooms.set(code,r);bind(r,0);return;
    }
    if(!codePattern.test(typeof m.code==='string'?m.code:''))return failure(ws,'NOT_FOUND');
    const r=rooms.get(m.code);if(!r||r.mode!==m.mode)return failure(ws,'NOT_FOUND');
    if(m.op==='join'&&only(m,['op','mode','code','name'])){
     if(r.game)return failure(ws,'STARTED');
     const i=r.members.indexOf(null);if(i<0)return failure(ws,'FULL');
     r.members[i]={name:nameFor(m.name,i),token:randomBytes(24).toString('hex'),ready:false,ws:null,offline:0};
     r.touched=time;bind(r,i);return;
    }
    if(m.op==='resume'&&only(m,['op','mode','code','token'])&&typeof m.token==='string'&&tokenPattern.test(m.token)){
     const i=r.members.findIndex(p=>p?.token===m.token);if(i<0)return failure(ws,'SESSION');
     r.touched=time;bind(r,i);return;
    }
    return failure(ws,'INVALID');
   }
   const r=room;if(rooms.get(r.code)!==r||r.members[seat]?.ws!==ws)return failure(ws,'SESSION');
   if(m.op==='leave'&&only(m,['op'])){
    if(r.game)closeRoom(r,'Bir oyuncu masadan ayrıldı.');else{leaveLobby(r,seat);ws.close(1000)}
    return;
   }
   if(m.op==='ready'&&only(m,['op','value'])&&!r.game&&typeof m.value==='boolean'){
    r.members[seat].ready=m.value;r.touched=time;publish(r);return;
   }
   if(m.rev!==r.rev)return failure(ws,'STALE');
   if(m.op==='start'&&only(m,['op','rev'])&&!r.game&&seat===r.host){
    if(!r.members.every(p=>p?.ready&&live(p)))return failure(ws,'WAITING');
    r.game=r.mode==='okey'?make101(rng):makeColumn(r.members.length,rng);
    r.touched=time;publish(r);return;
   }
   if(m.op==='rematch'&&only(m,['op','rev'])&&r.game?.end&&seat===r.host){
    r.game=null;r.members.forEach(p=>{if(p)p.ready=false});r.touched=time;publish(r);return;
   }
   if(m.op!=='move'||!r.game||r.game.end)return failure(ws,'INVALID');
   if(r.members.some(p=>!live(p)))return failure(ws,'PAUSED');
   if(r.game.turn!==seat)return failure(ws,'TURN');
   const error=apply(r,m);if(error)return failure(ws,'RULE',error);
   r.touched=time;publish(r,{seat,action:m.action});
  });
  ws.on('close',()=>{
   if(!room||rooms.get(room.code)!==room||room.members[seat]?.ws!==ws)return;
   const member=room.members[seat];member.ws=null;member.offline=now();publish(room);
  });
 });
 return {
  count:()=>wsServer.clients.size,
  upgrade:(req,socket,head)=>wsServer.handleUpgrade(req,socket,head,ws=>wsServer.emit('connection',ws)),
  shutdown:()=>{clearInterval(timer);clearInterval(heartbeat);for(const ws of wsServer.clients)ws.terminate();rooms.clear();wsServer.close()}
 };
}