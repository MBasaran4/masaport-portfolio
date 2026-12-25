
const online={active:false,synced:false,ws:null,session:null,state:null,request:null,feedCursor:0,retries:0,timer:null,error:""};
const onlineAvailable=location.protocol==="http:"||location.protocol==="https:";
const onlineKey="masaport-arena-session-v1";

const savedTournamentKey='masaport-saved-tournaments-v1';
function readSavedTournaments(){
 try{const rows=JSON.parse(localStorage.getItem(savedTournamentKey)||'[]');return Array.isArray(rows)?rows.filter(r=>/^[A-F0-9]{8}$/.test(r.code)&&/^[a-f0-9]{48}$/.test(r.token)&&typeof r.name==='string'&&typeof r.team==='string').slice(0,12):[]}catch{return []}
}
function writeSavedTournaments(rows){try{localStorage.setItem(savedTournamentKey,JSON.stringify(rows.slice(0,12)))}catch{}}
function rememberTournament(s){
 if(s.format!=='tactical'||!online.session)return;
 const {code,token}=online.session,rows=readSavedTournaments(),old=rows.find(r=>r.code===code&&r.token===token),name=s.tournament?.name||(s.quick?'5v5 maç':'11’e 11 maç'),team=s.tournament?.clubs[s.managerSeat]?.name||s.teams[s.seat]?.name||'Takım';
 if(old&&old.name===name&&old.team===team&&Date.now()-old.updated<60000)return;
 writeSavedTournaments([{code,token,name,team,updated:Date.now()},...rows.filter(r=>r.code!==code||r.token!==token)]);
}
function removeTournamentBookmark(session){
 if(!session)return;writeSavedTournaments(readSavedTournaments().filter(r=>r.code!==session.code||r.token!==session.token));
}
function savedTournamentMarkup(){
 const rows=readSavedTournaments();if(!rows.length)return '';
 return '<section class="arena-saved-tours" aria-label="Devam eden oturumlar"><h3>Devam eden oturumlar</h3><p class="hint">Oda açık kaldığı sürece aynı tarayıcıdan takımına dön.</p>'+rows.map((r,i)=>'<div class="arena-saved-row"><div><b>'+arenaEsc(r.name)+'</b><small>'+arenaEsc(r.team)+' · '+r.code+'</small></div><button type="button" data-resume-tour="'+i+'">Devam et</button><button class="ghost" type="button" data-forget-tour="'+i+'" title="Bu cihazdan kaydı kaldır" aria-label="Kayıt bağlantısını bu cihazdan kaldır">×</button></div>').join('')+'</section>';
}
function bindSavedTournaments(){
 const rows=readSavedTournaments();
 arena.querySelectorAll('[data-resume-tour]').forEach(b=>b.onclick=()=>{const saved=rows[+b.dataset.resumeTour];if(!saved||!onlineAvailable)return;leaveOnline(false);online.active=true;online.session={code:saved.code,token:saved.token};onlineStore(online.session);phase='onlineWait';render();connectArena()});
 arena.querySelectorAll('[data-forget-tour]').forEach(b=>b.onclick=()=>{const saved=rows[+b.dataset.forgetTour];if(saved){removeTournamentBookmark(saved);render()}});
}

function onlineStore(value){
 try{if(value)sessionStorage.setItem(onlineKey,JSON.stringify(value));else sessionStorage.removeItem(onlineKey);}catch{}
}
function onlineRead(){
 try{
  const s=JSON.parse(sessionStorage.getItem(onlineKey));
  if(s&&/^[A-F0-9]{8}$/.test(s.code)&&/^[a-f0-9]{48}$/.test(s.token))return s;
 }catch{}
 return null;
}
function leaveOnline(notify=true){
 if(notify&&online.state?.format==='tactical'&&(!online.state.tournament||online.state.phase==='waiting'))removeTournamentBookmark(online.session);
 cancelAnimationFrame(localFrame);clearTacticalClient();
 clearTimeout(online.timer);
 const old=online.ws;
 if(notify&&old?.readyState===WebSocket.OPEN&&online.session)old.send(JSON.stringify({type:"leave"}));
 online.ws=null;online.active=false;online.synced=false;online.state=null;online.session=null;online.request=null;online.error="";online.feedCursor=0;online.retries=0;
 onlineStore(null);if(old)old.close();
}
function startOnline(request){
 if(!onlineAvailable)return;
 leaveOnline(false);
 clearFeed();online.active=true;online.request=request;phase="onlineWait";render();connectArena();
}
function failArenaConnection(text){
 const creating=online.request?.type==="create"&&!online.session;
 leaveOnline(false);
 phase=creating?"intro":"onlineJoin";
 online.error=creating?text.create:text.join;
 render();
 el(creating?"arenaSetupOnlineError":"arenaJoinCode")?.focus();
}
function connectArena(){
 const ws=new WebSocket((location.protocol==="https:"?"wss:":"ws:")+"//"+location.host+"/arena-ws");
 online.ws=ws;
 ws.addEventListener("open",()=>{
  if(ws!==online.ws)return;
  ws.send(JSON.stringify({... (online.session?{type:'resume',...online.session}:online.request),compact:true}));
 });
 ws.addEventListener("message",event=>{
  if(ws!==online.ws)return;
  let msg;try{msg=JSON.parse(event.data);}catch{return;}
  if(msg.type==="session"){online.session={code:msg.code,token:msg.token};onlineStore(online.session);return;}
  if(msg.type==="state"){online.retries=0;online.error="";acceptArena(msg);return;}
  if(msg.type==="closed"||msg.type==="unavailable"){
   const closed=msg.type==="closed";removeTournamentBookmark(online.session);
   leaveOnline(false);phase="onlineJoin";online.error=closed?"Oda kapandı.":"Oda bulunamadı veya dolu.";render();return;
  }
  if(msg.type==="error"){
   online.error=online.session?"Bu hamle artık geçerli değil. Sırayı ve bakiyeyi kontrol et.":"Online oda açılamadı.";
   if(!online.session){
    failArenaConnection({
     create:"Oda oluşturulamadı. Oda kapasitesi dolmuş olabilir. Biraz sonra tekrar dene.",
     join:online.error
    });return;
   }
   if(online.state?.format==='tactical')refreshTactical();else render();
  }
 });
 ws.addEventListener("close",event=>{
  if(ws!==online.ws||!online.active)return;
  if(event.code===4001){leaveOnline(false);phase='onlineJoin';online.error='Oturum başka bir sekmede açıldı.';render();return;}
  online.synced=false;
  if(online.session&&online.retries<35){
   online.retries++;if(online.state?.format==='tactical')refreshTactical();else render();online.timer=setTimeout(connectArena,3000);return;
  }
  failArenaConnection({
   create:"Oda oluşturulamadı: Oyun sunucusuna bağlanılamadı. Yerelde npm start ile açtıysan sunucunun çalıştığını kontrol et.",
   join:"Bağlantı kurulamadı. Oda koduyla tekrar dene."
  });
 });
}
function acceptArena(s){
 if(s.format==='tactical'){acceptTactical(s);return;}
 online.state=s;online.synced=true;
 g=s.g;mode=s.mode;theme=g.theme;phase=s.phase==="waiting"?"onlineWait":s.phase;staff=s.staff;last=s.last;reserves=s.reserves;
 const f=s.fixture;
 if(phase==="match"){
  stage=f.stage;shown=f.shown;at=f.at;
  match={events:[...f.entries,f.current]};
  render();
  while(online.feedCursor<f.entries.length){
   const e=f.entries[online.feedCursor++];writeRows(e,e.phase==="pk"?2:3);eventRows=0;
  }
  writeRows(f.current,stage==="result"?(f.current.phase==="pk"?2:3):stage==="shot"&&f.current.phase!=="pk"?2:1);
 }else if(phase==="done"){
  match=f;render();
  while(online.feedCursor<f.events.length){
   const e=f.events[online.feedCursor++];writeRows(e,e.phase==="pk"?2:3);eventRows=0;
  }
 }else render();
}
function netAction(op,value){
 if(!online.synced||!online.state||online.state.persistence==='error'||!online.state.tournament&&!online.state.connected.every(Boolean)||online.ws?.readyState!==WebSocket.OPEN)return false;
 const s=online.state;online.ws.send(JSON.stringify({type:'act',rev:s.rev,op,value,turn:s.draft?.n,fixtureId:s.fixtureId,round:s.tournament?.round}));return true;
}
function either(op,value,local){if(online.active)netAction(op,value);else local();}

const modeLabel=value=>value==="surprise"?"Sürpriz liste":"Açık liste";
function roomSettings(havuz,liste,editable=false){
 return '<dl class="room-settings" '+(editable?'aria-live="polite"':'')+'><div class="room-settings-title">'+(editable?"Seçilen ayarlar":"Oda ayarları")+'</div><div><dt>Futbolcu havuzu</dt><dd '+(editable?'id="chosenTheme"':'')+'>'+THEMES[havuz].label+'</dd></div><div><dt>İhale modu</dt><dd '+(editable?'id="chosenMode"':'')+'>'+modeLabel(liste)+'</dd></div></dl>';
}
function updateRoomSettings(){
 const selectedTheme=el("chosenTheme"),selectedMode=el("chosenMode");
 if(selectedTheme)selectedTheme.textContent=THEMES[theme].label;
 if(selectedMode)selectedMode.textContent=modeLabel(mode);
}
function netWait(){
 const s=online.state;
 if(!s)return '<p class="label">Online · Futbol Edition</p><h2>Odaya bağlanılıyor</h2><p class="sub">İki cihazla oynanır.</p>';
 if(s.tournament){const c=s.tournament;return '<p class="label">Online · '+kindLabel(c.kind)+'</p><h2>'+arenaEsc(c.name)+'</h2><div class="arena-code"><p class="room-code">'+s.code+'</p>'+button('copyArenaCode','Kodu kopyala','ghost')+'<small role="status" id="arenaCopyStatus"></small></div><p class="sub">'+(s.seat===0?'Tüm menajerler katılınca draft başlar.':'Oda sahibini bekle.')+'</p>'+group(chip(s.connected.filter(Boolean).length+' / '+c.count+' bağlı'),chip(localBall.marketMoney(s.budget)+' / takım'))+'<ul class="arena-team-list">'+s.teams.map((club,i)=>'<li><small>Takım '+(i+1)+'</small><strong>'+(s.joined[i]?arenaEsc(club.name)+(s.connected[i]?' · Bağlı':' · Çevrimdışı'):'Rakip bekleniyor')+'</strong></li>').join('')+'</ul>'+(s.seat===0?button('netStart','Turnuva draftını başlat','cta',!s.connected.every(Boolean)):'');}
 if(s.format==='tactical')return '<p class="label">Online · 11’e 11</p><h2>Özel taktik odası</h2><div class="arena-code"><p class="room-code">'+s.code+'</p>'+button('copyArenaCode','Kodu kopyala','ghost')+'<small role="status" id="arenaCopyStatus"></small></div><p class="sub">'+(s.seat===0?'Arkadaşına kodu gönder.':'Oda sahibini bekle.')+'</p>'+group(chip(s.connected.filter(Boolean).length+' / 2 bağlı'),chip(localBall.marketMoney(s.budget)+' / takım'))+'<ul class="arena-team-list">'+s.teams.map((c,i)=>'<li><small>Takım '+(i+1)+'</small><strong>'+(s.joined[i]?arenaEsc(c.name)+(s.connected[i]?' · Bağlı':' · Çevrimdışı'):'Rakip bekleniyor')+'</strong></li>').join('')+'</ul>'+(s.seat===0?button('netStart','Draftı başlat','cta',!s.connected.every(Boolean)):'');
 return '<p class="label">Online · Futbol Edition</p><h2>Özel oda</h2><div class="arena-code"><p class="room-code" aria-label="Oda kodu">'+s.code+'</p>'+button('copyArenaCode','Kodu kopyala','ghost')+'<small role="status" id="arenaCopyStatus"></small></div><p class="sub">'+(s.seat===0?(s.connected.every(Boolean)?'İki takım da bağlı.':'Rakip bekleniyor. Kodu arkadaşına gönder.'):'Oda sahibinin başlamasını bekle.')+'</p>'+group(chip(s.connected.filter(Boolean).length+' / 2 bağlı'))+roomSettings(s.g.theme,s.mode)+'<ul class="arena-team-list" aria-label="Takımlar">'+s.g.clubs.map((club,i)=>'<li><small>Takım '+(i+1)+'</small><strong>'+(s.joined[i]?arenaEsc(club.name)+(s.connected[i]?' · Bağlı':' · Çevrimdışı'):'Rakip bekleniyor')+'</strong></li>').join('')+'</ul>'+
  (s.seat===0?button("netStart","İhaleyi başlat","cta",!s.connected.every(Boolean)):"");
}
function onlineNotice(){
 if(!online.active||!online.state)return "";
 const s=online.state;
 if(s.format==='tactical')return tacticalNotice();
 return '<div class="online-strip">'+chip("Online · "+s.code)+chip("Sen: "+arenaEsc(g.clubs[s.seat].name))+(!online.synced?chip("Yeniden bağlanılıyor") : !s.connected.every(Boolean)&&phase!=="onlineWait"?chip("Rakip bekleniyor"):"")+(online.error?'<p class="hint">'+online.error+'</p>':"")+'</div>';
}
function onlineGate(){
 if(!online.active)return;
 const s=online.state;const seat=s?.seat;
 const disable=sel=>arena.querySelectorAll(sel).forEach(b=>{b.disabled=true;});
 if(!online.synced||!s?.connected.every(Boolean)){disable("button:not(#copyArenaCode)");return;}
 if(phase==="bid"&&g.lot.turn!==seat)disable(".raise,#pass");
 if(phase==="coach"){
  if(staff.mode==="ready")disable("#ready"+(1-seat));
  if(staff.mode==="auction"&&staff.turn!==seat)disable(".raise,#coachPass");
  if(staff.mode==="choose"&&staff.turn!==seat||staff.mode==="replace"&&staff.loser!==seat)disable(".coach-pool button");
 }
}
