import type {PawnModel} from './pawns.js';
import type {Action,GameAdapter,Move} from './game-adapter.js';
import type {PublicState} from './engine.js';

export type ChatLine={name:string;text:string};
type Lobby={settings?:PublicState['settings'];chat:ChatLine[];type:'lobby';code:string;index:number;map:'tr'|'world';market:boolean;roundLimit?:number;timeLimitMs?:number;players:{name:string;online:boolean;ready:boolean;pawn?:PawnModel}[]};
export type Presence={
 reconnect:(number|null)[];chat:ChatLine[];
 afk:{target:number;epoch:number;canVote:boolean;needed:number;votes:number[]}[];
 gameId:string;revision:number;deadline:number|null;serverNow:number;online:boolean[];host:number};
type Session={code:string;token:string};
const sessionKey='property-empire.room';
function remember(session?:Session){
 try{if(session)sessionStorage.setItem(sessionKey,JSON.stringify(session));else sessionStorage.removeItem(sessionKey)}catch{}
}
export function previousRoom():Session|undefined{
 try{
  const value=JSON.parse(sessionStorage.getItem(sessionKey)||'null');
  if(typeof value?.code==='string'&&typeof value.token==='string')return value;
 }catch{}
}
type Snapshot=Presence&{type:'snapshot';gameId:string;state:PublicState;seat:number;action:Action['type'];dice?:number[]};
type Packet={type:'chat';chat:ChatLine[]}|({type:'session'}&Session)|({type:'presence'}&Presence)|Lobby|Snapshot|{type:'pong'}|{type:'error';code:string}|{type:'ack';requestId:string;version:number;replayed:boolean};
const onlineErrors:Record<string,string>={PAWN:'Geçersiz piyon seçimi.',
 EXPIRED:'Süre doldu.',SESSION:'Oturum bulunamadı. Süre dolmuş veya sunucu yeniden başlamış olabilir.',
 NAME:'İsim 2–24 karakter olmalı.',DUPLICATE:'Bu isim odada kullanılıyor.',FULL:'Oda dolu.',
 CAPACITY:'Beta sunucusu dolu. Daha sonra tekrar dene.',UNAVAILABLE:'Oda artık mevcut değil veya oyun başladı. Sunucu yeniden başlatılmış olabilir.',NOT_READY:'Yalnızca oda sahibi herkes hazırken başlatabilir.',
 ILLEGAL_MOVE:'Bu hamle yapılamaz. Sırayı ve işlem koşullarını kontrol et.',STALE_VERSION:'Masa güncellendi. Tekrar dene.'
};

export function connectRoom(entry:{type:string},ui:{
 status:(data:Presence)=>void; lobby:(data:Lobby)=>void;start:(game:GameAdapter,seat:number)=>void;
 update:(type:Action['type'],move:Move)=>void;error:(message:string,until?:number)=>void;chat:(lines:ChatLine[])=>void;notice:(text:string)=>void;
}){
 let socket:WebSocket,retry:number|undefined;
 let session=entry.type==='resume'?previousRoom():undefined;
 let attempts=0,until=0,restoring=false;
 let current:Snapshot|undefined,closed=false;
 let pending:{id:string;version?:number;resolve:(move:Move)=>void;reject:(e:Error)=>void}|undefined;
 function write(data:object){if(socket.readyState===WebSocket.OPEN)socket.send(JSON.stringify(data))}
 function fail(message:string){
  if(pending){pending.reject(new Error(message));pending=undefined}
  else ui.error(message);
 }
 const adapter:GameAdapter={
  snapshot:()=>structuredClone(current!.state),
  send(action){
   if(!current||restoring||pending||socket.readyState!==WebSocket.OPEN)throw Error('Bağlantı hazır değil.');
   const requestId=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('_');
   write({gameId:current.gameId,expectedVersion:current.state.version,requestId,action});
   return new Promise<Move>((resolve,reject)=>{pending={id:requestId,resolve,reject}});
  }
 };
 function open(){
 socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws');
 // A browser may keep a dead TCP connection open after the server drops it.
 let lastSeen=performance.now();
 const watchdog=window.setInterval(()=>{
  if(performance.now()-lastSeen>25000){
   const stale=socket;
   stale.onmessage=stale.onopen=stale.onclose=null;
   stale.close();lost(1006);
  }else if(session)write({type:'ping'});
 },10000);
 socket.onopen=()=>write(session?{type:'resume',...session}:entry.type==='resume'?entry:{resumable:true,...entry});
 socket.onclose=e=>lost(e.code);
 function lost(code:number){
  clearInterval(watchdog);
  if(closed)return;
  if(pending)fail('Bağlantı kesildi.');
  if(!until)until=performance.now()+180000;
  if(session&&![4001,4002,4003].includes(code)&&performance.now()<until){
   restoring=true;ui.error('Bağlantı koptu, yeniden bağlanılıyor…',until);
   retry=window.setTimeout(open,Math.min(500*2**attempts++,5000));
  }else{
   remember();
   ui.error(code===4001?'Oturum başka bir bağlantıda açıldı.':'Bağlantı kapandı. Sunucu yeniden başladıysa oyun kurtarılamaz.');
  }
 };
 socket.onmessage=e=>{
  if(closed)return;
  lastSeen=performance.now();
  const data:Packet=JSON.parse(e.data);
  if(data.type==='pong')return;
  if(data.type==='chat')return ui.chat(data.chat);
  if(data.type==='error'&&(data.code==='CHAT'||data.code==='VOTE')){
   ui.notice(data.code==='CHAT'?'Mesaj geçersiz veya çok hızlı gönderildi.':'Oylama artık geçerli değil.');
   return;
  }
  if(data.type==='session'){
   session={code:data.code,token:data.token};remember(session);until=attempts=0;return;
  }
  if(data.type==='presence'){
   if(current?.gameId===data.gameId&&!restoring)ui.status(data);
   return;
  }
  if(data.type==='lobby'){current=undefined;restoring=false;ui.lobby(data);return}
  if(data.type==='error'&&data.code==='SESSION'){remember();session=undefined;closed=true;socket.close()}
  if(data.type==='error')return fail(onlineErrors[data.code]||'İstek kabul edilmedi.');
  if(data.type==='ack'){
   if(pending?.id===data.requestId){
    if(data.replayed)return fail('Bu hamle daha önce işlendi.');
    pending.version=data.version;
   }
   return;
  }
  if(!current||restoring){restoring=false;current=data;ui.status(data);ui.start(adapter,data.seat);return}
  if(data.gameId!==current.gameId||data.state.version<=current.state.version)return;
  current=data;ui.status(data);
  const move={state:adapter.snapshot(),dice:data.dice};
  if(pending?.version===data.state.version){pending.resolve(move);pending=undefined}
  else ui.update(data.action,move);
 };
 }
 open();
 return {write,rematch(){if(current)write({type:'rematch',gameId:current.gameId})},
  close(){closed=true;clearTimeout(retry);remember();write({type:'leave'});socket.close()}};

}
