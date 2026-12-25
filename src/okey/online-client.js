const okNet={panel:null,room:null,ws:null,session:null,pending:null,feedback:'',retry:null,tries:0,attempt:null};
const okMode=colMode?'columns':'okey',okSessionKey='masaport-okey-online-'+okMode;
const okHttp=location.protocol==='http:'||location.protocol==='https:';
const escHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const localSeat=()=>okNet.room?.seat??0;
const netReady=()=>!okNet.room||(okNet.ws?.readyState===WebSocket.OPEN&&!okNet.room.paused&&!okNet.pending);
const netName=i=>okNet.room?.players[i]?(i===localSeat()?'Sen':escHtml(okNet.room.players[i].name)):null;
const onlineErrors={NOT_FOUND:'Oda bulunamadı. Kodu ve oyun türünü kontrol et.',FULL:'Oda dolu.',STARTED:'Bu oda oyuna başlamış.',CAPACITY:'Şu anda oda sınırına ulaşıldı.',SESSION:'Oturum sona ermiş. Kodu kullanarak yeniden katıl.',STALE:'Masa değişti. Güncel hamleyi tekrar seç.',TURN:'Şu anda sıra sende değil.',PAUSED:'Diğer oyuncunun yeniden bağlanması bekleniyor.',WAITING:'Önce herkes hazır olmalı.',INVALID:'Bu işlem şu anda yapılamıyor.'};
function onlineStatus(){
 if(!okNet.room)return '';
 const r=okNet.room;
 const s=okNet.ws?.readyState!==WebSocket.OPEN?'Yeniden bağlanıyor…':r.paused?'Oyun durakladı: oyuncunun dönmesi bekleniyor.':'Online özel oda · '+r.code;
 return '<p class="ok-online-status" role="status">'+s+'</p>';
}
function resetOnlinePlay(){
 clearTimeout(tabTimer);tabTimer=null;game=null;flash=-1;feedback='';selected=[];draft=[];rackSlots=[];
}
function clearSession(){
 try{sessionStorage.removeItem(okSessionKey)}catch{}
 okNet.session=null;
}
function clearOnline(message=''){
 clearTimeout(okNet.retry);okNet.retry=null;
 const ws=okNet.ws;okNet.ws=null;if(ws)ws.close();
 okNet.room=null;okNet.pending=null;okNet.tries=0;clearSession();resetOnlinePlay();
 okNet.feedback=message;okNet.panel=message?'join':null;render();
}
function onlineLeave(){
 if(okNet.room&&okNet.ws?.readyState===WebSocket.OPEN)okNet.ws.send(JSON.stringify({op:'leave'}));
 clearOnline();
}
function sendOnline(message){
 if(okNet.ws?.readyState!==WebSocket.OPEN){okNet.feedback='Bağlantı bekleniyor.';feedback=okNet.feedback;render();return false}
 okNet.ws.send(JSON.stringify(message));return true;
}
function onlineMove(action,args={}){
 if(!okNet.room||!netReady())return;
 if(sendOnline({op:'move',rev:okNet.room.rev,action,...args})){okNet.pending=action;render()}
}
function openOnline(m){
 if(!okHttp||okNet.ws)return;
 const ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/okey-ws');
 okNet.ws=ws;okNet.feedback='';render();
 ws.onopen=()=>{if(okNet.ws===ws)ws.send(JSON.stringify({...m,mode:okMode}))};
 ws.onmessage=e=>{
  if(okNet.ws!==ws)return;
  let x;try{x=JSON.parse(e.data)}catch{return}
  if(x.type==='tileBound'&&x.mode===okMode){
   okNet.session={code:x.code,token:x.token};okNet.tries=0;
   try{sessionStorage.setItem(okSessionKey,JSON.stringify(okNet.session))}catch{}
   return;
  }
  if(x.type==='tileRoom'&&x.mode===okMode){
   if(!okNet.room||x.code!==okNet.room.code||(!x.state&&game)||(x.state&&!game))resetOnlinePlay();
   okNet.room=x;okNet.feedback='';feedback='';
   game=x.state;
   if(x.receipt&&x.receipt===okNet.pending){
    if(['lay','discard','return','extend'].includes(x.receipt)){selected=[];draft=[]}
    okNet.pending=null;
   }else if(x.paused)okNet.pending=null;
   if(game&&!colMode){
    const held=new Set(game.seats[localSeat()].hand.map(t=>t.id));
    selected=selected.filter(id=>held.has(id));draft=draft.filter(d=>d.ids.every(id=>held.has(id)));
   }
   render();return;
  }
  if(x.type==='tileClosed'){clearOnline(x.message||'Oda kapandı.');return}
  if(x.type==='tileError'){
   const error=x.code==='RULE'?x.message:onlineErrors[x.code]||'İşlem tamamlanamadı.';
   if(!okNet.room){clearOnline(error);return}
   okNet.pending=null;okNet.feedback=error;feedback=error;render();
  }
 };
 ws.onclose=e=>{
  if(okNet.ws!==ws)return;
  okNet.ws=null;okNet.pending=null;
  if(e.code===4003){clearOnline('Bu oturum başka sekmede açıldı.');return}
  if(!okNet.session){okNet.feedback='Bağlantı açılamadı. Sunucunun çalıştığını kontrol et.';render();return}
  if(okNet.tries>=5){clearOnline('Yeniden bağlanılamadı. Oda kodunu kontrol et.');return}
  okNet.tries++;render();
  okNet.retry=setTimeout(()=>openOnline({op:'resume',...okNet.session}),Math.min(6000,800*2**(okNet.tries-1)));
 };
}
function startOnlineSession(){
 if(!okHttp)return;
 try{
  const s=JSON.parse(sessionStorage.getItem(okSessionKey)||'null');
  if(s&&/^[A-F0-9]{8}$/.test(s.code)&&/^[a-f0-9]{48}$/.test(s.token)){
   okNet.session=s;okNet.panel='join';openOnline({op:'resume',...s});return;
  }
 }catch{}
 const code=(new URLSearchParams(location.search).get('oda')||'').trim().toUpperCase();
 if(/^[A-F0-9]{8}$/.test(code)){okNet.attempt={code};okNet.panel='join';render()}
}
document.addEventListener('submit',e=>{
 if(e.target.id!=='ok-online-form')return;
 e.preventDefault();const d=new FormData(e.target),name=String(d.get('player')||'').trim();
 const join=okNet.panel==='join',code=String(d.get('code')||'').trim().toUpperCase();
 okNet.attempt={name,code};
 if(join&&!/^[A-F0-9]{8}$/.test(code)){okNet.feedback='Sekiz karakterli oda kodunu gir.';render();return}
 openOnline(join?{op:'join',code,name}:{op:'create',n:colMode?Number(d.get('n')):4,name});
});
async function onlineClick(id,b){
 if(id==='net-create'||id==='net-join'){okNet.panel=id.slice(4);okNet.feedback='';okNet.attempt=null;render();return true}
 if(id==='net-local'||id==='net-back'){clearOnline();return true}
 if(id==='net-copy'){await copyRoomCode(document.querySelector('#ok-room-code'),document.querySelector('#ok-copy-feedback'));return true}
 if(id==='net-leave'){
  if(!okNet.room?.state||okNet.room.phase==='finished'||await mpConfirm(b,'Odadan ayrıl?','Devam eden masa tüm oyuncular için kapanacak.','Odadan ayrıl','Masada kal'))onlineLeave();
  return true;
 }
 if(id==='net-ready'){sendOnline({op:'ready',value:!okNet.room.players[localSeat()]?.ready});return true}
 if(id==='net-start'||id==='net-rematch'){sendOnline({op:id==='net-start'?'start':'rematch',rev:okNet.room.rev});return true}
 return false;
}