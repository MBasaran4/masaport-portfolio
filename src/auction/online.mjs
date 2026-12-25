import {WebSocketServer,WebSocket} from 'ws';
import {randomBytes} from 'node:crypto';
import {createTactical,createQuickTactical,applyTactical,advanceTactical,tacticalView} from './tactical-online.mjs';
import {compactArenaState} from './online-wire.mjs';
import {roomRecord,roomFromRecord,tokenHash} from './tournament-store.mjs';
import {createTournament,applyTournament,advanceTournament,tournamentView,tournamentRoomExpiry} from './tournament.mjs';
import {SALE_MS,THEMES,create,normalizeArenaTeamName,open,pass,bid,fill,newCoachPhase,chooseCoach,bidCoach,withdrawCoach,readyCoach,COACH} from './football.mjs';

const EXPIRE=180000, ROOM_IDLE=1800000, MAX=24;
const invalid=()=>{throw new Error('invalid');};
const safeSend=(ws,data)=>{
 if(ws?.readyState!==WebSocket.OPEN)return;
 if(ws.bufferedAmount>256_000){ws.terminate();return;}
 ws.send(JSON.stringify(data));
};
const token=()=>randomBytes(24).toString('hex');
const pattern=/^[A-F0-9]{8}$/;
const sessionPattern=/^[a-f0-9]{48}$/;

export function createArenaOnline(rng,delayScale=1,store=null){
 const sockets=new WebSocketServer({noServer:true,maxPayload:2048,perMessageDeflate:false}),rooms=new Map();
 let stopped=false,dispatch=Promise.resolve();
 const enqueue=fn=>{dispatch=dispatch.then(fn).catch(()=>{});return dispatch};
 async function persistRoom(r){
  if(!store||!r.tournament)return true;
  if(r.pendingSave)await r.pendingSave;
  r.lastAttempt=Date.now();const record=JSON.parse(JSON.stringify(roomRecord(r)));
  const pending=store.save(record).then(()=>{r.storageState='durable';r.lastSave=Date.now();return true}).catch(()=>{r.storageState='error';console.error('Tournament checkpoint could not be saved');return false});
  r.pendingSave=pending;const ok=await pending;if(r.pendingSave===pending)r.pendingSave=null;return ok;
 }
 async function hibernate(r){
  if(!rooms.has(r.code)||r.members.some(m=>m?.ws))return;
  if(!await persistRoom(r)||r.members.some(m=>m?.ws))return;
  clearTimeout(r.timer);rooms.delete(r.code);
 }
 function wakeRoom(r){
  if(r.suspendedAt){if(r.tournament?.deadline!==null&&r.tournament?.deadline!==undefined)r.tournament.deadline+=Date.now()-r.suspendedAt;r.suspendedAt=null;for(const f of r.tournament?.live||[])if(f.game?.match)f.game.match.lastTick=Date.now();}
 }
 function snapshot(r,i){
  if(r.tournament){const v=tournamentView(r.tournament,i),joined=r.members.map(Boolean),connected=r.members.map(m=>!!m?.ws),pair=v.pair;return {type:'state',code:r.code,rev:r.rev,persistence:store?(r.storageState||'durable'):'temporary',...v,managerSeat:i,allConnected:connected,allJoined:joined,joined:pair?pair.map(n=>joined[n]):joined,connected:pair?pair.map(n=>connected[n]):connected};}
  if(r.tactical)return {type:'state',code:r.code,seat:i,rev:r.rev,joined:r.members.map(Boolean),connected:r.members.map(m=>!!m?.ws),...tacticalView(r.tactical,i)};
  const g=r.g,h=r.staff;
  const coachPublic=!!h&&['auction','replace','ready'].includes(h.mode);
  const list=r.mode==='open'&&r.phase!=='waiting'?g.list:g.list.map((p,k)=>k<g.i?p:{pos:p.pos});
  const staff=h?{mode:h.mode,pool:h.pool,turn:h.turn,price:h.price,leader:h.leader,loser:h.loser,paid:h.paid,ready:h.ready,picks:coachPublic?h.picks:[null,null]}:null;
  const clubs=g.clubs.map(c=>({...c,coach:coachPublic?c.coach:null}));
  return {type:'state',code:r.code,seat:i,rev:r.rev,phase:r.phase,mode:r.mode,joined:r.members.map(m=>!!m),connected:r.members.map(m=>!!m?.ws),g:{list,clubs,theme:g.theme,i:g.i,lot:g.lot,log:g.log},staff,last:r.last,reserves:r.reserves,fixture:null};
 }
 function publish(r){
  r.rev++;r.touched=Date.now();
  r.members.forEach((m,i)=>{if(m?.ws?.readyState!==WebSocket.OPEN)return;const state=snapshot(r,i);safeSend(m.ws,m.compact?compactArenaState(state,m.wire):state)});
 }
 function discard(r){
  if(!rooms.delete(r.code))return;
  clearTimeout(r.timer);
  if(store&&r.tournament)void store.delete(r.code).catch(()=>console.error('Tournament deletion failed'));
  for(const m of r.members)if(m?.ws){safeSend(m.ws,{type:'closed'});m.ws.close(1000);}
 }
 function next(r){
  const g=r.g;
  while(true){
   const lot=open(g);
   if(!lot){r.reserves=fill(g);r.staff=newCoachPhase(g);r.phase='coach';return;}
   if(lot.available.length){r.phase='bid';return;}
   pass(g);
  }
 }
 function scheduleTactical(r){
  r.timer=setTimeout(()=>{
   if(!rooms.has(r.code)||r.tactical.phase!=='match')return;
   if(advanceTactical(r.tactical,r.members.every(m=>m?.ws),Date.now(),delayScale)){r.phase=r.tactical.phase;publish(r);}
   if(r.tactical.phase==='match')scheduleTactical(r);
  },100);r.timer.unref();
 }
 function scheduleTournament(r){
  r.timer=setTimeout(async()=>{
   if(stopped||!rooms.has(r.code)||r.tournament.phase==='done')return;
   if(r.pendingSave){scheduleTournament(r);return;}
   if(store&&!r.members.some(m=>m?.ws)){r.suspendedAt??=Date.now();scheduleTournament(r);return;}
   if(r.storageState==='error'){if(Date.now()-(r.lastAttempt||0)>=5000){await persistRoom(r);publish(r)}scheduleTournament(r);return;}
   const signature=()=>JSON.stringify([r.tournament.phase,r.tournament.round,r.tournament.draft.n,r.tournament.live.map(f=>[!!f.result,f.game?.phase,f.game?.plans.map(Boolean)])]);
   const before=signature();
   if(advanceTournament(r.tournament,r.members.map(m=>!!m?.ws),r.members.map(m=>m?.away||0),Date.now(),delayScale)){r.phase=r.tournament.phase;if(store&&(signature()!==before||r.phase==='round'&&Date.now()-(r.lastSave||0)>=10000))await persistRoom(r);publish(r);}
   if(r.tournament.phase!=='done'&&!stopped)scheduleTournament(r);
  },100);r.timer.unref();
 }
 function apply(r,seat,m){
  if(r.tournament){const before=r.tournament.phase;applyTournament(r.tournament,seat,m.op,m.value,r.members.map(x=>!!x?.ws));r.phase=r.tournament.phase;if(before==='waiting'&&r.phase!=='waiting')scheduleTournament(r);return;}
  if(r.tactical){const before=r.tactical.phase;applyTactical(r.tactical,seat,m.op,m.value);r.phase=r.tactical.phase;if(before!=='match'&&r.phase==='match')scheduleTactical(r);return;}
  const g=r.g,h=r.staff;
  if(m.op==='start'&&r.phase==='waiting'&&seat===0&&r.members.every(member=>member?.ws)){
   next(r);return;
  }
  if(r.phase==='bid'&&g.lot?.turn===seat&&(m.op==='bid'||m.op==='pass')){
   if(m.op==='bid'&&(g.lot.price?(!Number.isInteger(m.value)||m.value<1||m.value>5):m.value!==0))invalid();
   const result=m.op==='bid'?bid(g,m.value):pass(g);
   if(result){
    r.last=result;
    if(result.winner===null){next(r);return;}
    r.phase='sale';
    r.timer=setTimeout(()=>{
     if(rooms.get(r.code)!==r||r.phase!=='sale'||r.last!==result)return;
     next(r);publish(r);
    },SALE_MS*delayScale);
    r.timer.unref();
   }
   return;
  }
  if(r.phase==='coach'){
   if(m.op==='coach'&&((h.mode==='choose'&&h.turn===seat)||(h.mode==='replace'&&h.loser===seat))){
    if(!chooseCoach(g,h,m.value,rng))invalid();
    if(r.last?.winner===null)r.last=null;
    if(h.mode==='handoff')h.mode='choose';
    return;
   }
   if(h.mode==='auction'&&h.turn===seat&&(m.op==='coachBid'||m.op==='coachPass')){
    if(!(m.op==='coachBid'?bidCoach(g,h,m.value):withdrawCoach(g,h)))invalid();return;
   }
   if(h.mode==='ready'&&m.op==='ready'){
    if(readyCoach(g,h,seat,m.value)){
     r.tactical=createQuickTactical(g.clubs,COACH);r.phase='match';scheduleTactical(r);
    }
    return;
   }
  }
  invalid();
 }
 sockets.on('connection',ws=>{
  let r,i,bound=false,lastTick=Date.now(),count=0;
  const handshake=setTimeout(()=>{if(!bound)ws.close(1008);},15000);handshake.unref();
  async function bind(room,index,compact=false){
   const member=room.members[index],previous=member.ws;
   r=room;i=index;bound=true;member.ws=ws;member.away=0;member.compact=compact;member.wire={};
   if(previous&&previous!==ws)previous.close(4001);
   clearTimeout(handshake);wakeRoom(r);
   if(store&&r.tournament)await persistRoom(r);
   safeSend(ws,{type:'session',code:r.code,token:member.token});
   publish(r);
  }
  ws.on('error',()=>{});
  ws.on('message',(buf,isBinary)=>{
   const now=Date.now();if(now-lastTick>=1000){count=0;lastTick=now;}
   if(++count>25||isBinary){ws.close(1008);return;}
   enqueue(async()=>{
   if(stopped||ws.readyState!==WebSocket.OPEN)return;
   let m;
   try {
    m=JSON.parse(buf.toString('utf8'));if(!m||typeof m!=='object'||Array.isArray(m))invalid();
    if(!bound){
     if(m.type==='create'){
      if(rooms.size>=MAX)invalid();
      const tactical=m.format==='tactical',tourney=m.format==='tournament';
      if(tourney&&![4,6,8].includes(m.count))invalid();
      if(!tactical&&!tourney&&(typeof m.theme!=='string'||!Object.hasOwn(THEMES,m.theme)||!['open','surprise'].includes(m.mode)))invalid();
      let code;do{code=randomBytes(4).toString('hex').toUpperCase();}while(rooms.has(code)||tourney&&store&&await store.load(code));
      const names=Array.from({length:tourney?m.count:2},(_,i)=>tourney?normalizeArenaTeamName(i===0&&typeof m.teamName==='string'&&m.teamName.trim()?m.teamName:'Takım '+(i+1),i):normalizeArenaTeamName(i===0?m.teamName:undefined,i));
      const tournament=tourney?createTournament({count:m.count,kind:m.kind,budget:m.budget,legs:m.legs,seconds:m.seconds,names,name:typeof m.name==='string'&&m.name.trim()?m.name.trim().slice(0,48):'MasaPort Turnuvası'},rng):null;
      const room={code,phase:'waiting',mode:m.mode,g:tactical||tourney?null:create(rng,m.theme,[m.teamName]),tournament,tactical:tactical?createTactical(names,m.budget):null,members:[{token:token(),ws:null,away:0},...Array(names.length-1).fill(null)],rev:0,staff:null,last:null,reserves:[],fixture:null,touched:now};
      rooms.set(code,room);await bind(room,0,m.compact===true);return;
     }
     if(typeof m.code!=='string'||!pattern.test(m.code))invalid();
     let room=rooms.get(m.code);
     if(!room&&store&&rooms.size<MAX&&['resume','join'].includes(m.type)){
      const saved=await store.load(m.code);
      const authorized=saved&&(m.type==='resume'&&typeof m.token==='string'&&sessionPattern.test(m.token)&&saved.members.some(x=>x?.tokenHash===tokenHash(m.token))||m.type==='join'&&saved.tournament?.phase==='waiting'&&saved.members.some(x=>!x));
      if(authorized){room=roomFromRecord(saved,rng);rooms.set(room.code,room);if(!['waiting','done'].includes(room.phase))scheduleTournament(room);}
     }
     if(!room){safeSend(ws,{type:'unavailable'});return;}
     if(m.type==='join'&&room.phase==='waiting'){
      const index=room.members.findIndex(x=>!x);
      if(index>=0){(room.tournament?room.tournament.draft:room.tactical?room.tactical.draft:room.g).clubs[index].name=normalizeArenaTeamName(room.tournament&&!(typeof m.teamName==='string'&&m.teamName.trim())?'Takım '+(index+1):m.teamName,index);room.members[index]={token:token(),ws:null,away:0};await bind(room,index,m.compact===true);return;}
     }
     if(m.type==='resume'&&typeof m.token==='string'&&sessionPattern.test(m.token)){
      const hash=tokenHash(m.token),index=room.members.findIndex(x=>x&&(x.token===m.token||x.tokenHash===hash));
      if(index>=0){room.members[index].token=m.token;await bind(room,index,m.compact===true);return;}
     }
     safeSend(ws,{type:'unavailable'});return;
    }
    if(r.members[i]?.ws!==ws||!rooms.has(r.code))return;
    if(r.pendingSave)await r.pendingSave;
    if(m.type==='leave'){if(r.phase==='done'||r.tournament&&r.phase!=='waiting'){ws.close(1000);return;}if(r.tournament&&i!==0){r.members[i]=null;ws.close(1000);await persistRoom(r);publish(r);return;}discard(r);return;}
    if(r.storageState==='error'&&!await persistRoom(r)){publish(r);invalid();}
    if(m.type!=='act'||!Number.isSafeInteger(m.rev)||typeof m.op!=='string'||!r.tournament&&!r.members.every(x=>x?.ws))invalid();
    // Only the other seat's updates may race a pre-match ready request.
    if(r.tournament){
     if(m.rev>r.rev||m.rev<0)invalid();
     if(m.op==='pick'){if(m.rev!==r.rev&&m.turn!==r.tournament.draft.n)invalid();}
     else if(m.op==='start'||m.op==='nextRound'){if(m.rev!==r.rev&&m.round!==r.tournament.round)invalid();}
     else {const f=r.tournament.live.find(f=>f.home===i||f.away===i);if(!f||m.fixtureId!==f.id)invalid();}
    }else if(r.tactical&&(r.phase==='match'||r.phase==='tactics'&&m.op==='ready11')){if(m.rev>r.rev||m.rev<0)invalid();}
    else if(m.op==='ready'&&r.phase==='coach'&&r.staff.mode==='ready'){
     if(typeof m.value!=='boolean'||m.rev>r.rev||m.rev<r.readySince)invalid();
     if(r.staff.ready[i]===m.value)return;
     if(m.rev<r.readyRevision[i])invalid();
     r.readyRevision[i]=r.rev+1;
    }else if(m.rev!==r.rev)invalid();
    apply(r,i,m);
    if(r.staff?.mode==='ready'&&r.readySince===undefined){
     r.readySince=r.rev+1;r.readyRevision=[r.readySince,r.readySince];
    }
    if(store&&r.tournament)await persistRoom(r);
    publish(r);
   }catch{safeSend(ws,{type:'error'});}
   });
  });
  ws.on('close',()=>{
   clearTimeout(handshake);
   enqueue(async()=>{if(stopped||!r||r.members[i]?.ws!==ws||!rooms.has(r.code))return;
   r.members[i].ws=null;r.members[i].away=Date.now();if(store&&r.tournament){if(!r.members.some(m=>m?.ws))r.suspendedAt=Date.now();await persistRoom(r);}publish(r);});
  });
 });
 const sweep=setInterval(()=>{
  const now=Date.now();
  for(const r of rooms.values()){
   if(r.pendingSave)continue;
   if(store&&r.tournament){if(!r.members.some(m=>m?.ws)&&r.suspendedAt&&now-r.suspendedAt>=EXPIRE){enqueue(()=>hibernate(r));continue;}if(r.phase==='waiting'&&r.members[0]?.ws){const policy=tournamentRoomExpiry(r.members,r.phase,now,EXPIRE);if(policy.release.length){enqueue(async()=>{for(const i of policy.release)if(!r.members[i]?.ws){r.members[i]=null;r.tournament.draft.clubs[i].name='Takım '+(i+1);}await persistRoom(r);publish(r)});}}continue;}
   if(now-r.touched>ROOM_IDLE){discard(r);continue;}
   if(r.tournament){const policy=tournamentRoomExpiry(r.members,r.phase,now,EXPIRE);if(policy.discard){discard(r);continue;}if(policy.release.length){for(const i of policy.release){r.members[i]=null;r.tournament.draft.clubs[i].name='Takım '+(i+1);}publish(r);}}
   else if(r.members.some(m=>m?.away&&now-m.away>EXPIRE))discard(r);
  }
  for(const ws of sockets.clients){
   if(ws.alive===false)ws.terminate();
   else {ws.alive=false;ws.ping();}
  }
 },15000);sweep.unref();
 sockets.on('connection',ws=>{ws.alive=true;ws.on('pong',()=>{ws.alive=true;});});
 return {
  count:()=>sockets.clients.size,
  upgrade(req,socket,head){if(stopped){socket.destroy();return;}sockets.handleUpgrade(req,socket,head,ws=>sockets.emit('connection',ws));},
  async shutdown(){if(stopped)return;stopped=true;clearInterval(sweep);for(const r of rooms.values())clearTimeout(r.timer);await dispatch;for(const r of rooms.values()){if(store&&r.tournament){await persistRoom(r);for(const m of r.members)if(m?.ws)m.ws.close(1012);rooms.delete(r.code)}else discard(r);}for(const ws of sockets.clients)ws.terminate();sockets.close();if(store)await store.close();}
 };
}
