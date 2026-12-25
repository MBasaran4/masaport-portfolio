import {PAWN_MODELS,pawnFor,pawnLabel,pawnPreview,pawnMeshImage,pawnColors,defaultPawn,validPawn,type PawnModel} from './pawns.js';
import {landmark,landmarkPlacement,landmarkCornerNeighbor} from './landmarks.js';
import {groupName,WORLD_LAYOUT} from './board.js';
import {PREF_KEY,DEFAULT_PREFS,parsePreferences,portfolio} from './storage.js';
import {guideEntries,updateMusic} from './ux.js';
import {hub,shell,ruleSheet,icon} from './platform.js';
import {mpConfirm,mpNavbar,mpSettingsBody,copyRoomCode} from './ui-chrome.js';
import {rollVisual,diceScene,pawnMotionPose,DICE_ROLL_MS,turnDockPlan} from './presentation.js';
import type {RollVisual,DockAction} from './presentation.js';
import {renderIsometric,coverArt} from './isometric.js';
import {RULES,buildingSaleValue,upgradeCost} from './rules.js';
import {BOARD,canChange,canMortgage,validSettings,events,remainingCycles,customRules,tradeBlock,validateTrade,liquidationCapacity,debtOptions,remainingMs,marketPercent,rent,tileName,mortgageValue,releaseCost} from './engine.js';
import {connectRoom,previousRoom,type Presence,type ChatLine} from './online.js';
import {localNow,startLocal,type Move,type Action,type GameAdapter} from './game-adapter.js';
import type {PublicState,Trade,Offer,Settings} from './engine.js';
let game:GameAdapter|null=null;
let state:PublicState|null=null;let selected=0;let error='';let camera:'iso'|'flat'='iso';let zoom=false;let focusBoard=false;let busy=false;let sound=true;let lastDice:number[]=[];let changes:Record<number,number>={};let effect='';let eventCard='';
let prefs={...DEFAULT_PREFS};
try{prefs=parsePreferences(localStorage.getItem(PREF_KEY))}catch{}
sound=prefs.sound;camera=prefs.camera;

function savePrefs(){prefs.sound=sound;prefs.camera=camera;try{localStorage.setItem(PREF_KEY,JSON.stringify(prefs))}catch{}}


const colors=pawnColors;const groupColors=['#35483e','#a67852','#80c2d5','#bd8bcf','#e5a265','#e4746d','#e4cc68','#65b98b','#7796e9'];
const root=document.getElementById('app')!;
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const btn=(label:string,type:string,more='',cls='')=>`<button class="${cls}" data-action="${type}" ${more}>${label}</button>`;
const pos=(i:number)=>i<=10?[11,11-i]:i<=20?[21-i,1]:i<=30?[1,i-19]:[i-29,11];
let connection:ReturnType<typeof connectRoom>|undefined;
let seat:number|undefined;
let disconnected='';
let epoch=0;
let ticker:number|undefined;
let presence:Presence|undefined;
let deadline=0,serverOffset=0;
const modeNames={classic:'Classic',plus:'Classic+',quick:'Hızlı Oyun',custom:'Özel Kurallar'};
const developmentNames={standard:'Tam grup ve dengeli gelişim',uneven:'Tam grup, serbest seviyeler',free:'Tekil mülkte serbest gelişim'};
function modeDescription(x:Settings){
 if(x.mode==='quick')return 'Hızlı Oyun · Classic · 45 dakika';
 if(x.mode!=='custom')return modeNames[x.mode]+' · Son oyuncu · Zorunlu müzayede · Dengeli gelişim · Nötr park';
 const end=x.timeLimitMs?x.timeLimitMs/1000+' sn':x.roundLimit?x.roundLimit+' tur':'Son oyuncu';
 return ['Özel Kurallar',modeNames[x.base],end,x.mandatory?'Zorunlu müzayede':'Müzayede yok',developmentNames[x.development],x.park?'Park havuzu':'Nötr park'].join(' · ');
}
function modeFields(id:string){
 return `<label for="${id}-mode">Oyun modu</label>
 <select id="${id}-mode" data-mode="${id}"><option value="classic">Classic</option><option value="plus" selected>Classic+</option><option value="quick">Hızlı Oyun · 45 dk</option><option value="custom">Özel Kurallar</option></select>
 <fieldset class="rule-options" id="${id}-custom" hidden disabled style="border:0;margin:0;padding:0;min-width:0">
 <label for="${id}-base">Ekonomi</label><select id="${id}-base"><option value="classic">Classic</option><option value="plus">Classic+</option></select>
 <label for="${id}-end">Bitiş</label><select id="${id}-end"><option value="last">Son oyuncu</option><option value="time">Süre (saniye)</option><option value="round">Tur sınırı</option></select>
 <input id="${id}-limit" aria-label="Süre veya tur sınırı" type="number" min="1" step="1" required disabled hidden>
 <label for="${id}-dev">Gelişim</label><select id="${id}-dev">${Object.entries(developmentNames).map(([v,label])=>`<option value="${v}">${label}</option>`).join('')}</select>
 <label class="check"><input type="checkbox" id="${id}-auction" checked><span>Zorunlu müzayede<small>Alınmayan mülk açık artırmaya çıkar.</small></span></label>
 <label class="check"><input type="checkbox" id="${id}-park"><span>Vergiler park havuzuna<small>Parkta duran oyuncu biriken vergileri alır.</small></span></label></fieldset>
 <p id="${id}-summary" class="muted tiny">${modeDescription({mode:'plus'})}</p>`;
}
function readMode(id:string):Settings{
 const field=(key:string)=>document.getElementById(id+'-'+key) as HTMLInputElement;
 const mode=field('mode').value as Settings['mode'];
 if(mode!=='custom')return {mode};
 const end=field('end').value,n=Number(field('limit').value);
 return {mode,base:field('base').value as 'classic'|'plus',mandatory:field('auction').checked,
  development:field('dev').value as keyof typeof developmentNames,park:field('park').checked,
  ...(end==='time'?{timeLimitMs:n*1000}:end==='round'?{roundLimit:n}:{})};
}
root.addEventListener('input',e=>{
 const id=(e.target as HTMLElement).id.split('-')[0];
 if(!['local','online'].includes(id)||!document.getElementById(id+'-mode'))return;
 const custom=document.getElementById(id+'-custom') as HTMLFieldSetElement;
 custom.hidden=custom.disabled=readMode(id).mode!=='custom';
 const limit=document.getElementById(id+'-limit') as HTMLInputElement;
 limit.hidden=limit.disabled=(document.getElementById(id+'-end') as HTMLSelectElement).value==='last';
 const x=readMode(id);
 const summary=document.getElementById(id+'-summary')!;
 summary.classList.toggle('rule-tags',x.mode==='custom');
 if(x.mode!=='custom'){summary.textContent=modeDescription(x);return}
 const end=x.timeLimitMs?x.timeLimitMs/1000+' sn':x.roundLimit?x.roundLimit+' tur':'Son oyuncu';
 const tags=[x.base==='plus'?'Classic+':'Classic',validSettings(x)?end:'Pozitif tam sayı girin.',
  {standard:'Dengeli',uneven:'Serbest seviye',free:'Tekil gelişim'}[x.development],
  x.mandatory?'Müzayede açık':'Müzayede kapalı',x.park?'Havuz açık':'Havuz kapalı'];
 summary.replaceChildren(...tags.map(text=>{const tag=document.createElement('span');tag.textContent=text;return tag}));
});
function economyPanel(s:PublicState){
 const eco=s.economy;
 if(!eco||!s.settings)return '';
 const target=(e:typeof eco.effects[number])=>events[e.card].scope==='player'?esc(s.players[e.target!].name):e.target===null?'Genel':groupName(s,e.target);
 const line=(e:typeof eco.effects[number])=>{
  const rule=events[e.card];
  return `${rule.label} · ${target(e)} · kira ${rule.percent>0?'+':''}%${rule.percent} · ${remainingCycles(s,e)} tam döngü`;
 };
 return `<div class="portfolio" id="economy"><strong>${modeDescription(s.settings)}</strong>
 ${customRules(s)?.park?`<p>Park havuzu · ${eco.pool} kredi</p>`:''}
 ${eco.jailOwner!==null?`<p>Hapis çıkış kartı · ${esc(s.players[eco.jailOwner].name)}</p>`:''}
 ${eco.effects.map(e=>`<p>${line(e)}</p>`).join('')}
 ${eco.choice?`<p role="status">${line(eco.choice)} veya ${events[eco.choice.card].cash} kredi</p>`:''}</div>`;
}
let chatLines:ChatLine[]=[],draftMessage='',retryUntil=0;
function chatHistory(){
 return chatLines.map(x=>`<div><b>${esc(x.name)}</b> · ${esc(x.text)}</div>`).join('');
}
function chatPanel(){
 return `<section class="panel" style="overflow-wrap:anywhere"><p class="eyebrow">Oda sohbeti</p>
 <div id="chat-log" role="log" style="max-height:8rem;overflow:auto">${chatHistory()}</div>
 <form id="chat-form" style="display:flex;gap:.35rem"><input id="chat-text" aria-label="Mesaj" placeholder="Mesaj yaz" style="min-width:0" value="${esc(draftMessage)}" maxlength="180" required><button type="submit">Gönder</button></form>
 <div>${['👏','👍','😄','🎲','🤝','😮'].map(x=>btn(x,'reaction',`data-emoji="${x}"`)).join('')}</div>
 <small role="status" id="net-notice"></small></section>`;
}
function showChat(lines:ChatLine[]){
 chatLines=lines;
 const el=document.getElementById('chat-log');
 if(el){el.innerHTML=chatHistory();el.scrollTop=el.scrollHeight}
}
function afkPanel(){
 if(!state||!presence||seat===undefined)return '';
 const me=seat;
 return presence.afk.map(a=>{
  const self=me===a.target;
  const vote=a.canVote&&!self&&!state!.players[me].out&&!a.votes.includes(me);
  return `<div class="portfolio" role="status">AFK · ${esc(state!.players[a.target].name)}
  ${a.canVote?` · Çıkarma oyları ${a.votes.length}/${a.needed}`:' · 60 sn hareketsiz'}
  ${self?' · Zorunlu hamlenizi yapın.':''}
  ${vote?btn('Çıkarma oyu ver','vote',`data-target="${a.target}" data-epoch="${a.epoch}"`):''}</div>`;
 }).join('');
}
function secondsLeft(end:number){return Math.max(0,Math.ceil((end-performance.now())/1000))}
function updateClock(){
 const countdown=document.getElementById('reconnect-clock');
 if(countdown)countdown.textContent=retryUntil?secondsLeft(retryUntil)+' sn':'';
 const auction=document.getElementById('auction-clock');
 if(auction)auction.textContent=secondsLeft(deadline)+' sn';
 root.querySelectorAll<HTMLElement>('[data-peer]').forEach(el=>el.textContent=peer(Number(el.dataset.peer)));
 const display=document.getElementById('turn-clock');
 const match=document.getElementById('match-clock');
 if(match&&state){
  const ms=remainingMs(state,seat===undefined?localNow():performance.now()+serverOffset);
  const secs=Math.ceil((ms??0)/1000);
  match.textContent=secs?`Maç ${Math.floor(secs/60)}:${String(secs%60).padStart(2,'0')}`:'Maç 0:00 · Son tur tamamlanıyor';
 }
 if(display)display.textContent=presence?.deadline==null?'':Math.max(0,Math.ceil((deadline-performance.now())/1000))+' sn';
}
function onlineStatus(data:Presence){
 if(presence?.gameId===data.gameId&&data.revision<presence.revision)return;
 presence=data;chatLines=data.chat;
 const alerts=document.getElementById('afk');
 if(alerts)alerts.innerHTML=afkPanel();
 serverOffset=data.serverNow-performance.now();
 deadline=performance.now()+(data.deadline??0)-data.serverNow;
 if(!ticker)ticker=window.setInterval(updateClock,250);
 updateClock();
}
function peer(id:number){
 const end=presence?.reconnect[id];
 return (presence?.host===id?'★ ':'')+(presence?.online[id]?'Çevrimiçi':'Çevrimdışı'+(end!=null?' · '+secondsLeft(end-serverOffset)+' sn':''));
}
function clearOnlineView(){
 epoch++;retryUntil=0;busy=false;updates.length=0;disconnected='';
 root.removeAttribute('aria-busy');
 root.querySelectorAll('dialog').forEach(d=>d.remove());
}
const updates:{type:Action['type'];move:Move}[]=[];
function leaveOnline(){
 clearOnlineView();clearInterval(ticker);ticker=undefined;presence=undefined;chatLines=[];draftMessage='';
 connection?.close();connection=undefined;seat=undefined;disconnected='';updates.length=0;
 if(location.search.includes('room='))history.replaceState(null,'',location.pathname);
}
function entryPaths(active:string){
 return '<div class="mp-switch">'+[['local','Aynı cihaz'],['online','Oda oluştur'],['join','Kodla katıl']].map(([key,label])=>key===active?'<span aria-current="page">'+label+'</span>':btn(label,key)).join('')+'</div>';
}
function onlineMenu(code='',resume?:ReturnType<typeof previousRoom>,joining=!!code){
 document.title='MasaPort · Property Empire';root.innerHTML=shell('');window.scrollTo(0,0);
 let panel=root.querySelector('.setup-controls')!;
 panel.innerHTML=`<p class="eyebrow">MASA KURULUMU</p><h2>${joining?"Kodla katıl":"Özel oda"}</h2>${entryPaths(joining?"join":"online")}
 <form id="room-form"><div class="setup-groups"><section><label for="nickname">Oyuncu adı</label><input id="nickname" required minlength="2" maxlength="24" autocomplete="off"></section>
 ${joining?`<section><label for="room-code">Oda kodu</label><input id="room-code" maxlength="8" placeholder="Davet kodu" value="${esc(code)}"></section>`:`<section><label for="online-map">Harita</label><select id="online-map"><option value="tr">Türkiye</option><option value="world">Dünya</option></select></section><section>${modeFields('online')}</section>`}
 </div><aside class="setup-recap"><h3>${joining?"Davet kodu":"Oda özeti"}</h3>
 ${joining?'<p>Oda sahibinden aldığın kodu gir.</p>':''}
<p class="mp-warning">Ücretsiz beta sunucusunun ilk bağlantısı gecikebilir. Sunucu yeniden başlarsa odalar ve online oyunlar silinir. Bağlantı koparsa 180 saniye içinde aynı sekmeden dön.</p>
 <button class="primary" type="submit" value="${joining?"join":"create"}">${joining?"Odaya katıl":"Özel oda oluştur"}</button></aside></form>
 <p class="error" id="room-error" role="alert"></p>`;
 if(location.protocol==='file:'){
  panel.querySelector('form')!.remove();
  panel.querySelector('#room-error')!.textContent='Online oyun için npm start ile sunucuyu başlat ve http://127.0.0.1:3000 adresini aç.';
  return;
 }
 const roomForm=panel.querySelector<HTMLFormElement>('#room-form')!;
 roomForm.querySelectorAll<HTMLSelectElement>('#online-map,#online-mode').forEach(select=>choiceCards(select));
 setupRecap(roomForm,'online'); panel.querySelector('.setup-recap')!.append(panel.querySelector('#room-error')!);
 const preview=()=>setupPreview(roomForm,'online');
 roomForm.addEventListener('input',event=>{
  if((event.target as Element).matches('#online-map,#online-mode'))preview();
 });
 if(!joining)preview();
 roomForm.onsubmit=e=>{
  e.preventDefault();
  const type=joining?'join':'create';
  const field=(id:string)=>document.getElementById(id) as HTMLInputElement;
  const name=field('nickname').value.trim();
  const entry=type==='create'?{type,name,map:field('online-map').value,settings:readMode('online')}:
   {type,name,code:field('room-code').value.trim().toUpperCase()};
  connection?.close();
  panel.querySelector('#room-error')!.textContent='Sunucuya bağlanılıyor…';
  begin(entry);
 };
 function begin(entry:{type:string}){
  connection=connectRoom(entry,{
   status:onlineStatus,chat:showChat,
   notice(text){const el=document.getElementById('net-notice');if(el)el.textContent=text},
   lobby({code,index,players,map,market,roundLimit,timeLimitMs,chat,settings}){
    chatLines=chat;retryUntil=0;
    if(state){clearOnlineView();state=null;seat=undefined;game=null;root.className='';delete root.dataset.version;root.innerHTML=shell('');panel=root.querySelector('.setup-controls')!}
    const ready=players[index].ready;
    const url=location.origin+'/?room='+code;
    panel.classList.add('mp-lobby');
    panel.innerHTML=`<div class="mp-lobby-details"><p class="eyebrow">BEKLEME ODASI</p><h2>Oda <span id="code">${code}</span></h2>${btn("Kodu kopyala","copy-code")}<small role="status" id="code-feedback"></small>
     <p>${map==='tr'?'Türkiye':'Dünya'} · ${settings?modeDescription(settings):market?'Pazar döngüsü':'Klasik'}${roundLimit?` · ${roundLimit} tur`:''}${timeLimitMs?` · ${timeLimitMs/1000} sn`:''} · ${players.length}/6</p>
     <div class="mp-invite"><input id="invite" aria-label="Davet bağlantısı" readonly value="${esc(url)}">${btn('Davet bağlantısını kopyala','copy')}</div>
     <div class="mp-seats">
     ${players.map((p,i)=>`<div class="player"><span class="lobby-pawn">${pawnPreview(pawnFor({id:i,pawn:p.pawn}),i)}<span>${i===0?'Oda sahibi · ':''}${esc(p.name)}${i===index?' (sen)':''}<small>${pawnLabel(pawnFor({id:i,pawn:p.pawn}))}</small></span></span><strong class="seat-status ${!p.online?'offline':p.ready?'ready':'waiting'}">${!p.online?'Çevrimdışı':p.ready?'Çevrimiçi · Hazır':'Çevrimiçi · Bekliyor'}</strong></div>`).join('')}
     ${players.length<6?'<small class="mp-empty">'+(6-players.length)+' boş koltuk</small>':''}</div>
     <button type="button" class="pawn-select lobby-pawn-select" data-action="lobby-pawn" aria-label="Piyonunu seç">${pawnChoiceButton(pawnFor({id:index,pawn:players[index].pawn}),index)}</button>
     ${btn(ready?'Hazır değilim':'Hazırım','ready','',ready?'':'primary')}
     ${index===0?btn('Oyunu başlat','start',players.length<2||players.some(p=>!p.ready)?'disabled':'',ready?'primary':''):'<p>Oda sahibinin başlatması bekleniyor.</p>'}
     ${btn('Odadan ayrıl','home')}<span id="reconnect-clock"></span><p id="room-error" class="error" role="alert"></p></div>${chatPanel()}`;
    panel.querySelector<HTMLButtonElement>('[data-action=copy-code]')!.onclick=()=>copyRoomCode(panel.querySelector('#code')!,panel.querySelector('#code-feedback')!);
    panel.querySelector<HTMLButtonElement>('[data-action=copy]')!.onclick=async e=>{
     const button=e.currentTarget as HTMLButtonElement;
     try{await navigator.clipboard.writeText(url);button.textContent='Davet bağlantısı kopyalandı'}
     catch{panel.querySelector<HTMLInputElement>('#invite')!.select();button.textContent='Seçili bağlantıyı kopyala'}
    };
    const pawnButton=panel.querySelector<HTMLButtonElement>('[data-action=lobby-pawn]')!;pawnButton.onclick=()=>openPawnPicker(pawnFor({id:index,pawn:players[index].pawn}),index,value=>connection?.write({type:'pawn',model:value}),pawnButton);
    panel.querySelector<HTMLButtonElement>('[data-action=ready]')!.onclick=()=>connection?.write({type:'ready',ready:!ready});
    const start=panel.querySelector<HTMLButtonElement>('[data-action=start]');
    if(start)start.onclick=()=>connection?.write({type:'start'});
   },
   start(adapter,id){
    clearOnlineView();
    game=adapter;seat=id;state=adapter.snapshot();selected=0;error=effect=eventCard='';changes={};lastDice=[];focusBoard=true;render();
   },
   update(type,move){updates.push({type,move});showNext()},
   error(message,until){
    retryUntil=until??0;
    if(until&&!ticker)ticker=window.setInterval(updateClock,250);
    if(state){
     disconnected=message;
     if(!busy)render();
    }else{
     panel.querySelector('#room-error')!.textContent=message;
     panel.querySelectorAll<HTMLButtonElement>('[data-action=ready],[data-action=start]').forEach(b=>b.disabled=true);
    }
   }
  });
 }
 if(resume){panel.querySelector('#room-error')!.textContent='Sunucuya bağlanılıyor…';begin({type:'resume',...resume})}
}
function showNext(){
 if(busy||!state||!updates.length)return;
 const {type,move}=updates.shift()!;
 busy=true;void present(state,type,move);
}
let readySeat:number|undefined;
let manualCamera=false;
let panelExpanded=true;
let resultTab='result';
const seenTips=new Set<string>();
function expectedSeat(s:PublicState){return s.auction?.next??s.active}
function refreshUX(){
 root.dataset.graphics=prefs.graphics;
 root.dataset.motion=reduced()?'reduced':prefs.motion;
 root.style.setProperty('--text-scale',String(prefs.textScale/100));
 updateMusic(state?.map??'hub',prefs.music&&audioActivated,prefs.musicVolume);
}
let audioActivated=false;
window.addEventListener('click',()=>{if(!audioActivated){audioActivated=true;refreshUX()}});
function hint(s:PublicState){
 const category:Partial<Record<PublicState['phase'],number>>={opening:0,buy:1,manage:2,auction:5,choice:6,debt:7};
 const index=category[s.phase];
 if(!prefs.hints||index===undefined)return '';
 const key=s.phase+':'+s.version;
 const first=!seenTips.has(s.phase)||seenTips.has(key);
 seenTips.add(s.phase);
 if(first)seenTips.add(key);
 return first?`<p class="ux-tip"><strong>${guideEntries[index][0]}</strong> · ${guideEntries[index][1]}</p>`:'';
}
function resultDetails(s:PublicState){
 const result=s.result!;
 const tabs=[['result','Sonuçlar'],['performance','Performans'],['summary','Oyun özeti']];
 const tabButtons=`<div class="mp-tabs">${tabs.map(([key,label])=>btn(label,'result-tab',`data-tab="${key}" aria-pressed="${resultTab===key}"`)).join('')}</div>`;
 if(resultTab==='result')return tabButtons+`<div class="results">${result.standings.map(row=>`<p class="result-row"><span class="result-rank">${row.rank??'—'}</span><span>${esc(s.players[row.id].name)}</span><strong>${row.netWorth} k <small>net varlık</small></strong></p>`).join('')}</div>`;
 if(resultTab==='summary')return tabButtons+`<div class="results"><p>${result.completedRounds} tam döngü · ${s.map==='tr'?'Türkiye':'Dünya'}</p><p>${s.settings?modeDescription(s.settings):'Property Empire'}</p></div>`;
 if(!s.stats)return tabButtons+'<p>Bu oturumda performans verisi yok.</p>';
 return tabButtons+s.stats.map((v,i)=>{
  const titles=[v.rentIn>=200?'Kira ustası':'',v.auctions>=2?'Müzayede ustası':'',v.trades>=2?'Anlaşma ustası':''].filter(Boolean);
  return `<div class="results"><strong>${esc(s.players[i].name)}</strong><p>Kira geliri ${v.rentIn} k · Kira gideri ${v.rentOut} k</p><p>Alım ${v.purchases} · Geliştirme ${v.builds} · Ticaret ${v.trades} · Müzayede zaferi ${v.auctions}</p>${titles.length?`<p>${titles.join(' · ')}</p>`:''}</div>`;
 }).join('');
}
// The toolbar is the only board-zoom control. Native scrolling and drag-pan remain available.
root.addEventListener('touchstart',e=>{
 if((e.target as Element).closest('.board-scroll'))manualCamera=true;
},{passive:true});
root.addEventListener('pointerdown',e=>{
 const box=(e.target as Element).closest<HTMLElement>('.board-scroll.zoomed');
 if(!box||busy||e.pointerType!=='mouse'||e.button!==0)return;
 const left=box.scrollLeft,top=box.scrollTop;
 let moved=false;
 function move(m:PointerEvent){
  const dx=m.clientX-e.clientX,dy=m.clientY-e.clientY;
  if(!moved&&Math.hypot(dx,dy)<5)return;
  moved=manualCamera=true;box!.scrollLeft=left-dx;box!.scrollTop=top-dy;
 }
 function finish(){
  window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',finish);
  if(moved){
   const stop=(c:MouseEvent)=>{c.preventDefault();c.stopImmediatePropagation()};
   root.addEventListener('click',stop,{capture:true,once:true});
   setTimeout(()=>root.removeEventListener('click',stop,true),0);
  }
 }
 window.addEventListener('pointermove',move);window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',finish);
});
const entryDrafts=new Map<string,string|boolean>();
let localPawnChoices:PawnModel[]=[];
function pawnChoiceButton(model:PawnModel,id:number){return pawnPreview(model,id)+'<span>'+pawnLabel(model)+'</span><small>Değiştir</small>';}
function openPawnPicker(model:PawnModel,id:number,choose:(value:PawnModel)=>void,trigger:HTMLElement){
 if(root.querySelector('.pawn-picker'))return;const d=document.createElement('dialog');d.className='pawn-picker';d.setAttribute('aria-labelledby','pawn-picker-title');
 d.innerHTML='<div class="dialog-heading"><div><p class="eyebrow">PİYON KOLEKSİYONU</p><h2 id="pawn-picker-title">Piyonunu seç</h2></div><button type="button" data-pawn-close aria-label="Kapat">×</button></div><p class="pawn-picker-hint">Modelini seç; oyuncu rengin aynı kalır.</p><div class="pawn-picker-grid">'+PAWN_MODELS.map(m=>'<button type="button" data-pawn-option="'+m.id+'" aria-pressed="'+(m.id===model)+'">'+pawnPreview(m.id,id,m.id===model)+'<span>'+m.label+'</span>'+(m.id===model?'<small>Seçili</small>':'<small>Seç</small>')+'</button>').join('')+'</div>';
 root.append(d);d.querySelector<HTMLButtonElement>('[data-pawn-close]')!.onclick=()=>d.close();
 d.querySelectorAll<HTMLButtonElement>('[data-pawn-option]').forEach(b=>b.onclick=()=>{const value=b.dataset.pawnOption;if(validPawn(value)){choose(value);d.close()}});
 d.onclose=()=>{d.remove();if(trigger.isConnected)trigger.focus({preventScroll:true})};d.showModal();d.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
}

function setup(){
 entryDrafts.clear();localPawnChoices=[];
 document.title='MasaPort · Oyun Merkezi';
 readySeat=undefined;manualCamera=false;resultTab='result';panelExpanded=true;seenTips.clear();refreshUX();
 propertyTab='general';wideAuction=false;zoom=false;
 delete root.dataset.version;
 root.className='';
 root.innerHTML=hub();
 window.scrollTo(0,0);
}
const ruleHints:Record<string,string>={
 classic:'Temel ekonomi',plus:'Piyasa etkileri ve şehir gündemi',
 last:'Tek oyuncu kalana kadar',time:'Süreyi saniye olarak gir',round:'Tur sayısını belirle',
 standard:'Grubu eşit geliştir',uneven:'Seti tamamla, seviyeyi seç',free:'Tam set gerekmez'
};
function choiceCards(select:HTMLSelectElement,players=false){
 if(select.dataset.mode){
  select.form!.querySelectorAll<HTMLSelectElement>('.rule-options select').forEach(field=>choiceCards(field));
 }
 const group=document.createElement('div');
 group.className='choice-cards';
 group.setAttribute('role','radiogroup');
 group.setAttribute('aria-label',select.labels?.[0]?.textContent?.split(select.options[0].text)[0]||'Oyuncu');
 select.after(group);
 select.hidden=true;
 for(const o of Array.from(select.options)){
  const label=document.createElement('label');
  const radio=document.createElement('input');
  radio.type='radio';radio.name=select.id+'-cards';radio.value=o.value;radio.checked=o.selected;
  radio.onchange=()=>{
   select.value=o.value;
   for(const type of ['input','change'])select.dispatchEvent(new Event(type,{bubbles:true}));
  };
  const sync=()=>radio.checked=o.selected;
  select.addEventListener('input',sync);select.addEventListener('change',sync);
  label.append(radio);
  if(players){
   const badge=document.createElement('b');badge.style.background=colors[Number(o.value)];
   badge.textContent=String(Number(o.value)+1);label.append(badge);
  }
  if(select.closest('.rule-options')){
   const text=document.createElement('span'),hint=document.createElement('small');
   hint.textContent=ruleHints[o.value];text.append(o.text,hint);label.append(text);
  }else label.append(o.text);
  group.append(label);
 }
}
function setupRecap(form:HTMLElement,kind:'local'|'online'){
 const recap=form.querySelector('.setup-recap')!;
 recap.prepend(root.querySelector('.mp-intro')!);
 const summary=form.querySelector('#'+kind+'-summary');
 if(summary)recap.querySelector('h3')!.after(summary);
}
function setupPreview(form:HTMLElement,kind:'local'|'online'){
  const mapSelect=form.querySelector<HTMLSelectElement>(kind==='online'?'#online-map':'#map')!;
  const map=mapSelect.selectedOptions[0].text;
  const intro=root.querySelector<HTMLElement>('.mp-intro')!;
  intro.querySelector('h1')!.textContent=map+' Edition';
  const edition=mapSelect.value as PublicState['map'];
  intro.dataset.map=edition;
  intro.querySelector('p:last-of-type')!.textContent=[3,19,39].map(id=>tileName({map:edition,worldLayout:WORLD_LAYOUT} as PublicState,id)).join(' · ');
  return map;
}
function localSetup(){
 document.title='MasaPort · Property Empire';root.innerHTML=shell(`<p class="eyebrow">MASA KURULUMU</p><h2>Masayı hazırla</h2>
 ${entryPaths("local")}
 <form id="setup"><div class="setup-groups"><fieldset class="seats"><legend>Oyuncular · 2–6 kişi</legend><div class="seat-list"></div><button type="button" id="add-seat">+ Oyuncu ekle</button></fieldset><textarea id="names" hidden>Oyuncu 1\nOyuncu 2</textarea>
 <section><label for="map">Harita</label><select id="map"><option value="tr">Türkiye</option><option value="world">Dünya</option></select>
 </section><section>${modeFields('local')}</section></div>
 <aside class="setup-recap"><h3>Oyun özeti</h3>
 <p id="local-review" aria-live="polite"></p>
 <p class="mp-warning">Oyun yalnızca bu sekmede tutulur. Sayfayı yenilersen veya kapatırsan oyun kaybolur.</p>
 <button type="submit" class="primary">Yeni oyun başlat ${icon('arrow')}</button>
 <p class="error" id="setup-error" role="alert"></p></aside></form>`);
 const form=document.getElementById('setup')!;
 setupRecap(form,'local');
 const update=()=>{
  const count=(document.getElementById('names') as HTMLTextAreaElement).value.split('\n').filter(v=>v.trim()).length;
  const map=setupPreview(form,'local');
  document.getElementById('local-review')!.textContent=`${count} oyuncu · ${map} · Kişi başı ${RULES.startingCash} kredi`;
 };
 const source=form.querySelector<HTMLTextAreaElement>('#names')!;
 const seats=form.querySelector<HTMLElement>('.seat-list')!;
 const add=form.querySelector<HTMLButtonElement>('#add-seat')!;
 function drawSeats(){
  const rows=source.value.split('\n');
  rows.forEach((_,id)=>localPawnChoices[id]??=defaultPawn(id));
  seats.innerHTML=rows.map((name,id)=>'<div class="seat-row"><label><b style="background:'+colors[id]+'">'+(id+1)+'</b><input aria-label="Oyuncu '+(id+1)+'" required pattern=".*\\S.*" value="'+esc(name)+'"></label><button class="pawn-select" type="button" data-pawn-seat="'+id+'" aria-label="Oyuncu '+(id+1)+' piyon seç">'+pawnChoiceButton(localPawnChoices[id],id)+'</button><button class="seat-remove" type="button" data-remove-seat="'+id+'" aria-label="Oyuncu '+(id+1)+' kaldır" '+(rows.length<=2?'disabled':'')+'>−</button></div>').join('');
  seats.querySelectorAll<HTMLButtonElement>('[data-remove-seat]').forEach(button=>button.onclick=()=>{
   const id=+button.dataset.removeSeat!,values=source.value.split('\n');values.splice(id,1);localPawnChoices.splice(id,1);source.value=values.join('\n');drawSeats();add.focus();
  });
  seats.querySelectorAll<HTMLButtonElement>('[data-pawn-seat]').forEach(button=>button.onclick=()=>{const id=+button.dataset.pawnSeat!;openPawnPicker(localPawnChoices[id],id,value=>{localPawnChoices[id]=value;button.innerHTML=pawnChoiceButton(value,id);button.setAttribute('aria-label','Oyuncu '+(id+1)+' piyon seç · '+pawnLabel(value))},button)});
  add.disabled=rows.length>=6;update();
 }
 seats.oninput=()=>source.value=Array.from(seats.querySelectorAll('input'),x=>x.value).join('\n');
 add.onclick=()=>{source.value+='\nOyuncu '+(seats.children.length+1);drawSeats();seats.querySelector<HTMLInputElement>('.seat-row:last-child input')!.select()};
 source.oninput=drawSeats;drawSeats();
 form.querySelectorAll<HTMLSelectElement>('#map,#local-mode').forEach(x=>choiceCards(x));
 form.addEventListener('input',update);update();window.scrollTo(0,0);
}
const audioData:Record<string,string>=JSON.parse(document.getElementById('audio-data')?.textContent||'{}');
const audioCache=new Map<string,HTMLAudioElement>();
function playSound(name:string){if(!sound||!audioData[name])return;try{let a=audioCache.get(name);if(!a){a=new Audio(audioData[name]);a.volume=prefs.volume;audioCache.set(name,a)}a.volume=prefs.volume;a.currentTime=0;void a.play().catch(()=>{})}catch{/* Audio must never block a game action. */}}
const wait=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,prefs.motion==='fast'?ms*.35:ms));
const reduced=()=>prefs.motion==='reduced'||matchMedia('(prefers-reduced-motion: reduce)').matches;
function lock(){root.querySelectorAll<HTMLButtonElement|HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('button,input,select,textarea').forEach(x=>x.disabled=true);root.querySelectorAll('[data-tile][tabindex]').forEach(x=>x.setAttribute('tabindex','-1'));root.setAttribute('aria-busy','true')}
function diceStage(){return root.querySelector<HTMLElement>('.dice-stage')!}
function rollResult(dice:number[]){
 return diceScene(dice,1,camera)+'<strong class="dice-total">'+dice.join(' + ')+' = '+(dice[0]+dice[1])+'</strong>';
}
async function showDice(dice:number[]){
 lastDice=dice;
 const mode=reduced()||prefs.graphics==='low'?'reduced':prefs.motion==='fast'?'fast':'normal';
 const stage=diceStage();
 if(mode==='reduced'){playSound('dice-roll-reduced');stage.innerHTML=rollResult(dice);return;}
 const view=camera,duration=DICE_ROLL_MS[mode],start=performance.now();
 stage.innerHTML=diceScene(dice,0,view);playSound('dice-roll-'+mode);
 await new Promise<void>(resolve=>{
  let frame=0,finished=false;
  const finish=()=>{if(finished)return;finished=true;cancelAnimationFrame(frame);clearTimeout(deadline);resolve()};
  const deadline=window.setTimeout(finish,duration+120);
  const paint=(now:number)=>{if(finished||!stage.isConnected){finish();return}const t=Math.min(1,(now-start)/duration);stage.innerHTML=diceScene(dice,t,view);if(t<1)frame=requestAnimationFrame(paint);else finish()};
  frame=requestAnimationFrame(paint);
 });
 if(stage.isConnected)stage.innerHTML=rollResult(dice);
 await wait(280);
}
async function animateRoll(v:RollVisual){
 if(prefs.vibration)try{navigator.vibrate?.(24)}catch{}
 await showDice(v.dice);
 if(reduced()||(!v.path.length&&v.jumpTo===null))return;
 const board=root.querySelector<HTMLElement>('.board-scroll')!;const oldPawn=board.querySelector<HTMLElement|SVGGraphicsElement>(`[data-pawn="${v.actor}"]`);if(!oldPawn)return;
 const view=camera,model=pawnFor(state!.players[v.actor]),iso=board.querySelector<SVGSVGElement>('.iso-board');
 const relative=(x:number,y:number)=>{const b=board.getBoundingClientRect();return {x:x-b.left+board.scrollLeft-board.clientLeft,y:y-b.top+board.scrollTop-board.clientTop}};
 const boardScale=()=>iso?.getScreenCTM()?.a??1;
 type Anchor={x:number;y:number;scale:number};
 const loc=(tile:number,final=false):Anchor|null=>{
  const el=board.querySelector(`[data-tile="${tile}"]`);if(!el)return null;
  const r=(el.querySelector('.tile-face')||el).getBoundingClientRect();
  if(view==='iso'){
   const sc=boardScale(),others=final?state!.players.filter(p=>!p.out&&p.pos===tile&&p.id!==v.actor):[],ids=[...others.map(p=>p.id),v.actor].sort((a,b)=>a-b),count=ids.length,i=ids.indexOf(v.actor),row=Math.floor(i/3),inRow=Math.min(3,count-row*3),dx=((i%3)-(inRow-1)/2)*(inRow===2?29:23);
   return {...relative(r.left+r.width/2+dx*sc,r.top+r.height/2-(12+row*15)*sc),scale:sc*(count===1?.85:count===2?.72:.62)};
  }
  const row=el.querySelector('.pawns')?.getBoundingClientRect(),small=el.classList.contains('model-tile'),w=small?12:19;
  const occupied=final?state!.players.filter(p=>!p.out&&p.pos===tile&&p.id!==v.actor&&p.id<v.actor).length:0;
  return {...relative(row?Math.min(r.right-8,row.left+w/2+occupied*(w+2)):r.left+r.width/2,row?r.bottom-3-(small?8:11):r.bottom-13),scale:w/48};
 };
 const oldRect=oldPawn.getBoundingClientRect(),matrix=oldPawn instanceof SVGGraphicsElement?oldPawn.getScreenCTM():null;
 let from:Anchor=matrix?{...relative(matrix.e,matrix.f),scale:Math.hypot(matrix.a,matrix.b)}:{...relative(oldRect.left+oldRect.width/2,oldRect.top+oldRect.height/2),scale:(oldPawn.querySelector('.pawn-preview')?.getBoundingClientRect().width??19)/48};
 if(!from.scale)return;
 const ghost=document.createElement('span');ghost.className='moving-pawn';ghost.dataset.pawnModel=model;ghost.dataset.camera=view;ghost.setAttribute('aria-hidden','true');
 ghost.innerHTML=`<span class="moving-pawn-shadow"></span><svg class="pawn-preview" viewBox="-24 -44 48 58" aria-hidden="true"><image href="${pawnMeshImage(model,v.actor,view,false)}" x="-24" y="-44" width="48" height="58"/></svg>`;
 const body=ghost.querySelector<SVGSVGElement>('.pawn-preview')!,shadow=ghost.querySelector<HTMLElement>('.moving-pawn-shadow')!;
 const paint=(at:Anchor,pose:ReturnType<typeof pawnMotionPose>)=>{
  const sc=at.scale,lift=pose.lift*sc;ghost.style.left=at.x+'px';ghost.style.top=at.y+'px';ghost.style.width=48*sc+'px';ghost.style.height=58*sc+'px';ghost.dataset.lift=lift.toFixed(2);
  // The overhead view depicts lift through scale, not impossible vertical travel.
  body.style.transform=view==='iso'?`translateY(${-lift}px) rotate(${pose.tilt}deg)`:`scale(${1+pose.lift*.006}) rotate(${pose.tilt}deg)`;
  shadow.style.opacity=String(pose.shadowOpacity);shadow.style.transform=`translate(-50%,-50%) scale(${pose.shadowScale})`;
 };
 paint(from,pawnMotionPose(0));board.append(ghost);oldPawn.style.visibility='hidden';
 const follow=(at:Anchor)=>{if(manualCamera)return;if(board.scrollWidth>board.clientWidth)board.scrollLeft=Math.max(0,at.x-board.clientWidth/2);if(board.scrollHeight>board.clientHeight)board.scrollTop=Math.max(0,at.y-board.clientHeight/2)};
 const step=async(target:Anchor,special=false)=>{
  const origin=from,direction=target.x>=origin.x?1:-1,duration=(special?390:165)*(prefs.motion==='fast'?.35:1),start=performance.now();
  await new Promise<void>(resolve=>{
   let frame=0,done=false;
   const finish=()=>{if(done)return;done=true;cancelAnimationFrame(frame);clearTimeout(deadline);paint(target,pawnMotionPose(1));resolve()};
   const deadline=window.setTimeout(finish,duration+100);
   const tick=(now:number)=>{if(done||!ghost.isConnected){finish();return}const t=Math.min(1,(now-start)/duration),pose=pawnMotionPose(t,special,direction),u=pose.travel;
    const at={x:origin.x+(target.x-origin.x)*u,y:origin.y+(target.y-origin.y)*u,scale:origin.scale+(target.scale-origin.scale)*u};paint(at,pose);follow(at);if(t<1)frame=requestAnimationFrame(tick);else finish()};
   frame=requestAnimationFrame(tick);
  });from=target;
 };
 try{
  for(let i=0;i<v.path.length;i++){if(!ghost.isConnected)return;const target=loc(v.path[i],i===v.path.length-1&&v.jumpTo===null);if(target)await step(target)}
  if(v.jumpTo!==null&&ghost.isConnected){const target=loc(v.jumpTo,true);if(target)await step(target,true)}
  const destination=v.jumpTo??v.path.at(-1);
  if(destination!==undefined&&ghost.isConnected){
   board.querySelector('.selected')?.classList.remove('selected');board.querySelector(`[data-tile="${destination}"]`)?.classList.add('selected');
   // Tiny damped upright settle after the final impact.
   const settle=body.animate([{transform:'rotate(0deg)'},{transform:'rotate(3deg)',offset:.22},{transform:'rotate(-1.5deg)',offset:.54},{transform:'rotate(0deg)'}],{duration:prefs.motion==='fast'?66:190,easing:'ease-out'});
   await wait(210);settle.cancel();
  }
 }finally{ghost.remove();oldPawn.style.visibility=''}
}
async function act(type:Action['type'],more:Omit<Action,'type'>={},localSeat?:number){
 if(!game||!state||busy)return;
 if(type==='roll'&&(state.phase!=='roll'||(seat!==undefined&&(seat!==state.active||disconnected))))return;
 if(seat===undefined&&state.phase!=='finished'&&readySeat!==expectedSeat(state))return;
 const before=state;
 busy=true;
 let move;
 try{
  move=await game.send({...more,type},localSeat);
 }catch(e){
  busy=false;
  const message=(e as Error).message;
  playSound('error');
  const tradeError=document.getElementById('trade-error');
  if((type==='offer'||type==='counter')&&tradeError&&!updates.length){tradeError.textContent=message;return}
  error=message;render();showNext();return;
 }
 if(type==='offer'||type==='counter')document.querySelector<HTMLDialogElement>('#trade-dialog')?.close('sent');
 await present(before,type,move);
}
async function present(before:PublicState,type:Action['type'],move:Move){
 const generation=epoch;
 const {state:next,dice}=move;
 const visual=dice?rollVisual(before,next,dice):undefined;
 const landing=visual?.path.at(-1);
 const card=move.card??(landing!==undefined&&BOARD[landing].kind==='event');
 lock();error='';try{
  if(type==='startRoll')await showDice(next.startDice[before.active]);else if(visual)await animateRoll(visual);}catch(e){console.warn('Görsel efekt atlandı',e)}finally{if(epoch!==generation)return;state=next;busy=false;root.removeAttribute('aria-busy');}
 changes=Object.fromEntries(next.players.map(p=>[p.id,p.cash-before.players[p.id].cash]).filter(([,d])=>d!==0));const logChanged=next.log.at(-1)!==before.log.at(-1);const bought=next.assets.some((a,i)=>a.owner!==null&&before.assets[i].owner===null);const built=next.assets.some((a,i)=>a.level>before.assets[i].level);effect=next.players[before.active].out&&!before.players[before.active].out&&before.phase==='debt'?next.log.slice().reverse().find(x=>x.includes('iflas etti.'))||'Borç çözüldü':next.phase==='finished'?'Oyun tamamlandı':bought?'Yeni mülk edinildi':built?'Yeni bina inşa edildi':card?'':logChanged?next.log.at(-1)||'':'';
 const upgrade=type==='build'&&before.map===next.map&&next.version===before.version+1
  ?landmark(next,next.assets.findIndex((a,i)=>a.level===5&&before.assets[i].level===4)):undefined;
 if(upgrade)effect=upgrade.name+' inşa edildi';
 if(next.phase==='finished')playSound('victory');else if(bought)playSound(type==='buy'?'purchase':'lot-won');else if(built)playSound('purchase');else if(type==='bid')playSound('bid');else if(Object.values(changes).some(d=>d<0))playSound('rent');else if(type!=='roll'&&type!=='startRoll')playSound('ui-click');
 if(next.version!==before.version){
  const recent=next.log.slice().reverse().find(x=>x.startsWith('Şehir gündemi:'));
  eventCard=recent&&(card||recent===next.log.at(-1)&&logChanged)?recent:'';
 }
 if(type==='roll'){selected=next.players[before.active].pos;focusBoard=!manualCamera;}else if(before.players[before.active].pos!==next.players[before.active].pos){selected=next.players[before.active].pos;focusBoard=!manualCamera}render();

 if(upgrade){
  const notice=root.querySelector('.action-feedback');
  if(notice)setTimeout(()=>notice.remove(),3000);
  if(!reduced())root.querySelector('[data-model="'+upgrade.key+'"]')?.animate([{opacity:0},{opacity:1}],300);
 }
 changes={};effect='';showNext();
}
function cityEventHTML(entry:string){
 const [name,note,impact]=entry.slice('Şehir gündemi: '.length).split(' · ');
 return `<section class="event-card" role="status"><p class="eyebrow">ŞEHİR GÜNDEMİ</p><h3>${esc(name)}</h3><span>${esc(note||'')}</span><strong>${esc(impact||'')}</strong></section>`;
}
function portfolioHTML(s:PublicState,id:number){const p=s.players[id],v=portfolio(s,id);return `<div class="portfolio"><div class="portfolio-top"><strong>${esc(p.name)}</strong><strong>${v.net} k</strong></div><p class="muted tiny">Tahmini tasfiye serveti · ${v.count} mülk · ${v.buildings} bina seviyesi</p><div class="portfolio-metrics"><span>Nakit <b>${v.cash}</b></span><span>Varlık <b>${v.propertyValue}</b></span><span>İpotekli <b>${v.mortgaged}</b></span><span>Borç <b>${v.debt}</b></span></div>${groupedDeeds(s,id)}</div>`}
function openSettings(){
 const d=document.createElement('dialog');d.id='settings-dialog';d.className='mp-settings-dialog';
 const toggle=(id:string,label:string,on:boolean)=>`<label class="mp-setting mp-setting-toggle" for="pref-${id}"><span>${label}</span><input type="checkbox" id="pref-${id}" ${on?'checked':''}></label>`;
 const range=(id:string,label:string,level:number)=>`<label class="mp-setting" for="pref-${id}"><span>${label} <output for="pref-${id}">%${Math.round(level*100)}</output></span><input type="range" min="0" max="100" id="pref-${id}" value="${Math.round(level*100)}"></label>`;
 const select=(id:string,label:string,values:Array<[string,string]>,current:string)=>`<label class="mp-setting" for="pref-${id}">${label}<select id="pref-${id}">${values.map(([v,t])=>`<option value="${v}" ${v===current?'selected':''}>${t}</option>`).join('')}</select></label>`;
 d.innerHTML=mpSettingsBody('Property Empire',[
 ['Ses',toggle('sound','Ses efektleri',sound)+range('volume','Efekt seviyesi',prefs.volume)+toggle('music','Müzik',prefs.music)+range('music-volume','Müzik seviyesi',prefs.musicVolume)],
 ['Görüntü',select('camera','Kamera',[['iso','İzometrik'],['flat','Üstten']],camera)+select('graphics','Grafik kalitesi',[['auto','Otomatik'],['low','Düşük'],['high','Yüksek']],prefs.graphics)+select('text','Yazı boyutu',[100,115,130].map(v=>[String(v),'%'+v]),String(prefs.textScale))],
 ['Oynanış',select('speed','Animasyon',[['system','Normal'],['fast','Hızlı'],['reduced','Azaltılmış']],prefs.motion)+toggle('vibration','Titreşim',prefs.vibration)+toggle('hints','Eğitim ipuçları',prefs.hints)]
 ]);
 d.setAttribute('aria-labelledby','preferences-heading');
 d.querySelectorAll('[data-close-preferences]').forEach(b=>b.addEventListener('click',()=>d.close()));
 d.querySelectorAll<HTMLInputElement>('input[type=range]').forEach(input=>input.addEventListener('input',()=>{const out=d.querySelector<HTMLOutputElement>('output[for="'+input.id+'"]');if(out)out.value='%'+input.value}));
 root.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
}
const kinds:Record<string,string>={property:'Şehir mülkü',transport:'Ulaşım',utility:'Hizmet',event:'Şehir gündemi',tax:'Vergi',start:'Başlangıç'};
function deedArt(kind:string,group:number){const h=18+(group%4)*6;const art=kind==='property'?`<path d="M21 52L49 36 77 52 49 68Z" fill="currentColor" opacity=".12"/><path d="M24 30L37 22 50 30V51L37 59 24 51Z M45 ${36-h}L58 ${28-h} 71 ${36-h}V52L58 60 45 52Z" fill="currentColor" opacity=".24" stroke="currentColor"/><path d="M24 30L37 38 50 30M37 38V59M45 ${36-h}L58 ${44-h} 71 ${36-h}M58 ${44-h}V60M29 42l4 2m-4 4 4 2m30-11 4-2m-4 7 4-2" fill="none" stroke="currentColor" stroke-width="1.5"/>`:kind==='transport'?`<path d="M25 18h48v35H25zM31 24h36v16H31zM33 57l-7 9m39-9 7 9M24 65h50" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="34" cy="47" r="3" fill="currentColor"/><circle cx="64" cy="47" r="3" fill="currentColor"/>`:kind==='utility'?`<path d="M55 12L31 43h18l-6 25 26-34H51Z" fill="currentColor" opacity=".72"/>`:`<path d="M49 10L75 24V55L49 70 23 55V24Z M49 22V58M35 40H63" fill="none" stroke="currentColor" stroke-width="2"/>`;return `<svg class="deed-art" viewBox="0 0 98 80" aria-hidden="true"><circle cx="49" cy="40" r="34" fill="none" stroke="currentColor" opacity=".22"/><circle cx="49" cy="40" r="29" fill="none" stroke="currentColor" opacity=".13"/>${art}</svg>`}
function propertyCard(s:PublicState,id:number,mode:'full'|'compact'|'purchase'='full'){
 const t=BOARD[id],a=s.assets[id],p=s.players[s.active];
 const compact=mode==='compact',purchase=mode==='purchase';
 const owner=a.owner===null?'Sahipsiz':s.players[a.owner].name;
 const balance=p.cash-t.price;
 const leaseLabel=t.kind==='property'?'Temel kira':t.kind==='transport'?'Tek hat kirası':'Kira';
 const baseRent=t.kind==='property'?t.rent:t.kind==='transport'?RULES.transportRent[1]:null;
 const unit=purchase?' k':'';
 return `<div class="deed ${compact?'compact':purchase?'purchase-deed':''}" style="--deed-color:${t.group?groupColors[t.group]:'#b9ac80'}">
  <div class="deed-band"><span>${esc(kinds[t.kind]||'Özel kare')}</span><span>${t.group?groupName(s,t.group):'Kare '+id}</span></div>
  <div class="deed-heading"><div>
   <h3>${esc(tileName(s,id))}</h3>
   ${purchase?'':`<div class="deed-owner">${esc(owner)}${a.mortgaged?' · İpotekli':''}${compact&&a.level?' · Seviye '+a.level:''}</div>`}
  </div>${compact?'':deedArt(t.kind,t.group)}</div>
  ${t.price?`<div class="deed-values">
   <div><small>Liste fiyatı</small><strong>${t.price}${unit}</strong></div>
   <div><small>${leaseLabel}</small><strong>${baseRent===null?'Zara bağlı':baseRent+unit}</strong></div>
   ${purchase?`<div class="purchase-balance"><small>Alım sonrası bakiye</small><strong>${balance<0?'Yetersiz bakiye':balance+' k'}</strong></div>`:compact?'':`
    <div><small>İpotek değeri</small><strong>${mortgageValue(id)}</strong></div>
    <div><small>${t.kind==='utility'?'Son zara göre kira':'Güncel kira'}</small><strong>${a.owner===null?'—':rent(s,id)}</strong></div>`}
  </div>`:t.kind==='tax'?`<p>Ödeme: ${t.rent} kredi</p>`:''}
  ${t.kind==='property'&&mode==='full'?`<div class="level-track" aria-label="Bina seviyesi ${a.level}/${RULES.maxLevel}">${Array.from({length:RULES.maxLevel},(_,i)=>`<i class="${i<a.level?'built':''}"></i>`).join('')}<small>Seviye ${a.level}/${RULES.maxLevel}</small></div>`:''}
  ${purchase?`<div class="purchase-actions">
   ${btn('Satın al','buy',balance<0||a.owner!==null||!t.price?'disabled':'','primary')}
   ${btn(customRules(s)?.mandatory===false?'Satın almadan geç':'Müzayedeye bırak','auction')}
  </div>`:''}
 </div>`;
}
function eligibleTrade(s:PublicState,owner:number){return BOARD.filter(t=>t.price>0&&s.assets[t.id].owner===owner)}
function tradeChoices(s:PublicState,owner:number,side:string){const eligible=eligibleTrade(s,owner);const card=s.economy?.jailOwner===owner?`<label class="trade-choice"><input type="checkbox" name="${side}Card">Hapis çıkış kartı</label>`:'';
 return card+(eligible.length?eligible.map(t=>`<label class="trade-choice" style="--deed-color:${(t.group?groupColors[t.group]:'#b9ac80')}"><input type="checkbox" name="${side}" value="${t.id}"><span><b>${esc(tileName(s,t.id))}</b><small>${t.price} kredi · ${t.group?groupName(s,t.group):'Mülk'}${s.assets[t.id].mortgaged?' · İPOTEKLİ':''}${s.assets[t.id].level?' · Seviye '+s.assets[t.id].level:''}</small></span></label>`).join(''):'<p class="muted tiny">Takasa uygun mülk yok.</p>')}
function openTrade(from:number,previous?:Offer){
 const trigger=document.activeElement as HTMLElement|null;
 if(!state||state.players[from]?.out)return;
 const s=state,p=s.players[from],others=s.players.filter(x=>!x.out&&x.id!==from&&(!previous||x.id===previous.from));
 if(!others.length)return;
 const other=others[0];const d=document.createElement('dialog');d.className='trade-dialog';d.id='trade-dialog';d.innerHTML=`<div class="dialog-heading"><div><p class="eyebrow">ÖZEL ANLAŞMA</p><h2>Ticaret masası</h2><p class="muted tiny">İpotekler ücretsiz devredilir. Binalı grupların tümünü seçin.</p></div><button data-action="close-trade" type="button" aria-label="Ticaret penceresini kapat">✕</button></div><form id="trade" data-from="${from}" data-offer="${previous?.id??''}"><div class="trade-body"><label for="trade-to">Ticaret ortağı</label><select id="trade-to">${others.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><div class="trade-columns"><section><p class="eyebrow">SEN VERİYORSUN · ${esc(p.name)}</p><label for="giveCash">Nakit (en çok ${p.cash})</label><input id="giveCash" type="number" min="0" max="${p.cash}" value="0" required><div class="trade-choices">${tradeChoices(s,p.id,'give')}</div></section><section><p class="eyebrow" id="partner-label">SEN ALIYORSUN · ${esc(other.name)}</p><label for="takeCash" id="take-label">Nakit (en çok ${other.cash})</label><input id="takeCash" type="number" min="0" max="${other.cash}" value="0" required><div class="trade-choices" id="take-choices">${tradeChoices(s,other.id,'take')}</div></section></div></div><div class="trade-footer"><p class="trade-summary" id="trade-summary" aria-live="polite"></p><p class="error" id="trade-error" role="alert"></p><button type="submit" class="primary">${esc(p.name)} adına ${previous?'karşı teklif':'teklif'} gönder</button></div></form>`;root.append(d);d.addEventListener('close',()=>{d.remove();
 if(d.returnValue==='sent'&&seat===undefined){
  const latest=root.querySelector<HTMLElement>('.trade-inbox article:last-child');
  if(latest){
   latest.scrollIntoView({block:'nearest'});
   if(matchMedia('(min-width:901px)').matches&&latest.getBoundingClientRect().top<80)window.scrollTo(0,0);
   latest.querySelector('summary')?.focus({preventScroll:true});
   return;
  }
 }
 (trigger?.isConnected?trigger:root.querySelector<HTMLElement>('[data-action=manage-trade],[data-action=open-trade]'))?.focus({preventScroll:true})});if(previous){
  if(previous.card)d.querySelector<HTMLInputElement>(previous.card==='give'?'[name=takeCard]':'[name=giveCard]')!.checked=true;
  d.querySelector<HTMLInputElement>('#giveCash')!.value=String(previous.takeCash);
  d.querySelector<HTMLInputElement>('#takeCash')!.value=String(previous.giveCash);
  for(const side of ['give','take'] as const)for(const id of previous[side==='give'?'take':'give'])
   d.querySelector<HTMLInputElement>(`input[name="${side}"][value="${id}"]`)!.checked=true;
 }
 const partner=d.querySelector<HTMLSelectElement>('#trade-to')!;
 choiceCards(partner,true);
 if(seat===undefined&&!previous){
  const sender=document.createElement('select');sender.id='dialog-from';
  for(const x of s.players.filter(x=>!x.out))sender.add(new Option(x.name,String(x.id),false,x.id===from));
  const label=document.createElement('label');label.htmlFor=sender.id;label.textContent='Gönderen';
  d.querySelector('.trade-body')!.prepend(label,sender);choiceCards(sender,true);
  sender.onchange=()=>{d.close();d.remove();openTrade(Number(sender.value))};
 }
 d.showModal();updateTradeSummary()}
function getTrade():Trade{const d=document.getElementById('trade-dialog')!;const val=(id:string)=>(document.getElementById(id) as HTMLInputElement).value;const ids=(side:string)=>Array.from(d.querySelectorAll<HTMLInputElement>(`input[name="${side}"]:checked`),x=>Number(x.value));return {...(d.querySelector('[name=giveCard]:checked')?{card:'give' as const}:d.querySelector('[name=takeCard]:checked')?{card:'take' as const}:{}),to:Number(val('trade-to')),give:ids('give'),take:ids('take'),giveCash:Number(val('giveCash')),takeCash:Number(val('takeCash'))}}
function updateTradeSummary(){const d=document.getElementById('trade-dialog');if(!d||!state)return;const t=getTrade();d.querySelector('#trade-summary')!.textContent=`Veriyorsun: ${t.give.length} mülk + ${t.giveCash} kredi · Alıyorsun: ${t.take.length} mülk + ${t.takeCash} kredi`;
 let reason='';
 try{validateTrade(state,Number(d.querySelector('form')!.dataset.from),t)}
 catch(e){reason=(e as Error).message}
 const empty=!t.card&&!t.give.length&&!t.take.length&&t.giveCash===0&&t.takeCash===0;
 if(empty)d.querySelector('#trade-summary')!.textContent='Başlamak için nakit gir veya bir mülk seç.';
 d.querySelector('#trade-error')!.textContent=empty?'':reason;
 d.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled=!!reason;
}
function tradeReceipt(s:PublicState,t:Trade,from=s.active){return `<div class="trade-receipt"><div><p class="eyebrow">${esc(s.players[from].name)} VERİYOR</p><strong>${t.giveCash} kredi</strong>${t.card==='give'?'<p>Hapis çıkış kartı</p>':''}${t.give.map(i=>propertyCard(s,i,'compact')).join('')||'<p class="muted tiny">Mülk yok</p>'}</div><div><p class="eyebrow">${esc(s.players[t.to].name)} VERİYOR</p><strong>${t.takeCash} kredi</strong>${t.card==='take'?'<p>Hapis çıkış kartı</p>':''}${t.take.map(i=>propertyCard(s,i,'compact')).join('')||'<p class="muted tiny">Mülk yok</p>'}</div></div>`}
function offerPanel(s:PublicState,incoming:string[]){
 const live=s.players.filter(x=>!x.out);
 if(disconnected||['opening','finished'].includes(s.phase)||live.length<2||seat!==undefined&&s.players[seat].out)return '';
 const list=s.offers.filter(t=>seat===undefined||[t.from,t.to].includes(seat));
 const picker=seat===undefined?`<label>Teklifi gönderen<select id="trade-from">${live.map(x=>`<option value="${x.id}" ${x.id===s.active?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label>`:'';
 return `<section class="panel trade-panel">${picker}${btn('Yeni teklif','open-trade')}
 <p role="status">Bekleyen teklifler · ${list.length}</p>${list.map(t=>{
  const data=`data-offer="${t.id}"`,reason=tradeBlock(s,t);
  const name=esc(s.players[t.to].name);
  if(seat===undefined||seat===t.to){
   const side=(key:'give'|'take',cash:number)=>[
    cash?cash+' k':'',t.card===key?'Hapis çıkış kartı':'',
    t[key].length>1?t[key].length+' mülk':t[key].map(id=>esc(tileName(s,id))).join('')
   ].filter(Boolean).join(' + ')||'—';
   incoming.push(`<article class="offer-decision">
    <strong>#${t.id} · ${esc(s.players[t.from].name)} → ${name}</strong>
    <p>${name} alıyor: ${side('give',t.giveCash)}<br>Veriyor: ${side('take',t.takeCash)}</p>
    <details><summary>Teklif ayrıntıları</summary>${tradeReceipt(s,t,t.from)}</details>
    ${reason?`<small>${esc(reason)}</small>`:''}
    <div>${btn('Kabul et','accept',data+(reason?' disabled':'')+' aria-label="'+name+' olarak kabul et"','primary')}${btn('Reddet','reject',data)}${btn('Karşı teklif','counter',data)}</div>
   </article>`);
   if(seat!==undefined)return '';
  }
  return `<article class="portfolio"><strong>#${t.id} · ${esc(s.players[t.from].name)} → ${name}</strong>
   ${tradeReceipt(s,t,t.from)}

   ${seat===undefined||seat===t.from?btn('Geri çek','retract',data):''}</article>`;
 }).join('')}</section>`;
}
function debtHTML(s:PublicState,interactive:boolean){
 const d=s.debt!,v=liquidationCapacity(s),pos=s.players[s.active].pos;
 const creditor=d.creditor===null?'Banka':esc(s.players[d.creditor].name);
 const cause=d.resume==='jailMove'?'Gözaltından çıkış':d.creditor!==null?'Kira':
  BOARD[pos].kind==='tax'?'Vergi':BOARD[pos].kind==='event'?'Şehir gündemi':'Banka borcu';
 const options=debtOptions(s).map(({tile,type,value,reason})=>{
  const balance=v.cash+value-v.debt;
  const preview=balance<0?`Kalan açık ${-balance} k`:`Ödeme sonrası ${balance} k`;
  return `<div class="portfolio"><strong>${esc(tileName(s,tile))}</strong><br>
   ${btn(type==='sell'?`Bina sat +${value} k`:`İpotek et +${value} k`,type,`data-id="${tile}" ${reason||!interactive?'disabled':''}`)}
   <p class="muted tiny">${reason||preview}</p></div>`;
 }).join('');
 const consequence=d.creditor===null?'Mülkler bankaya döner.':`Mülkler ipotekleriyle ${creditor} adlı oyuncuya geçer.`;
 return `<div class="debt-panel"><h3>${cause} · ${esc(tileName(s,pos))}</h3>
  <p>Alacaklı <strong>${creditor}</strong></p>
  <p role="status">Borç <b>${v.debt} k</b> · Nakit ${v.cash} k · Açık <b>${v.shortfall} k</b></p>
  <p>Bina satışı ${v.buildingSales} k · İpotek ${v.mortgages} k</p>
  <p>Azami ödeme kapasitesi <strong>${v.maximum} k</strong></p>
  <p class="muted">İşlem süresi sınırsız. Nakit yeterli olduğunda ödeme otomatik yapılır.</p>
  ${options}
  <p>${v.canBankrupt?`Tüm kaynaklardan sonra ${v.uncovered} k eksik kalır. İflas ederseniz oyundan elenirsiniz. ${creditor} ${v.maximum} k alır. ${consequence}`:
   `Borç karşılanabilir, iflas edilemez. Tüm kaynaklar kullanılırsa ödeme sonrası ${v.maximum-v.debt} k kalır.`}</p>
</div>`;
}
function openingHTML(s:PublicState){
 const opening=s.opening;
 const group=opening?.groups.find(g=>g.length>1);
 const tie=opening&&s.version>=s.players.length;
 const rows=s.order.map(id=>{
  const dice=s.startDice[id];
  const value=dice.length?`${dice.join(' + ')} = ${dice[0]+dice[1]}`:'';
  const waiting=opening?.groups.some(g=>g.length>1&&g.includes(id)&&(g!==group||g.indexOf(id)>=opening.rolled));
  const label=opening&&s.active===id?'Sırada':waiting?'Bekliyor':'';
  return `<li>${esc(s.players[id].name)} · ${waiting&&value?'Önceki atış ':''}${value} ${label}</li>`;
 }).join('');
 const heading=tie?`Eşitlik · Tekrar atacaklar: ${group!.map(id=>esc(s.players[id].name)).join(', ')}`:opening?'Başlangıç zarları':'Kesinleşen başlangıç sırası';
 return `<div aria-live="polite"><strong>${heading}</strong><ol>${rows}</ol></div>`;
}
let propertyTab='general',wideAuction=false;
function groupedDeeds(s:PublicState,id:number){
 const owned=BOARD.filter(t=>s.assets[t.id].owner===id);
 return [...new Set(owned.map(t=>t.group))].sort().map(g=>
  `<div class="mp-group" style="--stripe:${groupColors[g]||'#d8b477'}"><small>${g?groupName(s,g):'Ulaşım ve hizmet'}</small>
   ${owned.filter(t=>t.group===g).map(t=>`<button data-tile="${t.id}">${esc(tileName(s,t.id))} <small>${s.assets[t.id].mortgaged?'İpotekli':s.assets[t.id].level?'S'+s.assets[t.id].level:rent(s,t.id)+' k'}</small></button>`).join('')}</div>`).join('');
}
function previewRent(s:PublicState,id:number,changes:Partial<PublicState['assets'][number]>){
 return rent({...s,assets:s.assets.map((a,i)=>i===id?{...a,...changes}:a)},id);
}
function groupInfo(s:PublicState,id:number,owner:number){
 const t=BOARD[id];
 const peers=BOARD.filter(x=>t.group?x.group===t.group:x.kind===t.kind);
 return `<p class="muted tiny">${t.group?groupName(s,t.group):esc(kinds[t.kind])} · ${esc(s.players[owner].name)} ${peers.filter(x=>s.assets[x.id].owner===owner).length}/${peers.length}</p>`;
}
function management(s:PublicState,id:number,canAct:boolean){
 const a=s.assets[id],t=BOARD[id];
 if(!t.price)return propertyCard(s,id);
 const tabs=[['general','Genel'],...(t.group?[['develop','Geliştirme']]:[]),['finance','Finans']];
 const tab=tabs.some(([k])=>k===propertyTab)?propertyTab:'general';
 const actHere=canAct&&a.owner===s.active;
 let body='';
 if(tab==='general')body=propertyCard(s,id)+groupInfo(s,id,a.owner??s.active);
 else{
  const player=s.players[s.active],name=esc(tileName(s,id));
  const access=a.owner===null?'Bu mülk sahipsiz.':a.owner!==s.active||seat!==undefined&&seat!==a.owner?'Yalnızca mülk sahibi yönetebilir.':!canAct?'Yönetim aşamasını bekle.':'';
  const action=(title:string,key:string,blocked:boolean,primary=true)=>actHere?btn(title,key,`data-id="${id}" ${blocked?'disabled':''}`,primary?'primary':''):'';
  const value=(label:string,text:string)=>`<div><small>${label}</small><strong>${text}</strong></div>`;
  let details='',buttons='',reason=access;
  if(tab==='develop'){
   const peers=BOARD.filter(x=>x.group===t.group);
   const count=peers.filter(x=>s.assets[x.id].owner===a.owner).length;
   const max=a.level===RULES.maxLevel,cost=max?0:upgradeCost(t.group,a.level+1);
   const free=customRules(s)?.development==='free';
   if(!reason&&!canChange(s,id,1)){
    reason=max?'En yüksek seviyeye ulaşıldı.':a.mortgaged?'Önce ipoteği kaldır.':
     !free&&count<peers.length?`Tam set gerekli · ${count}/${peers.length} mülk sende.`:
     !free&&peers.some(x=>s.assets[x.id].mortgaged)?'Gruptaki ipotekleri kaldır.':
     player.cash<cost?`Nakit yetersiz · ${cost-player.cash} k eksik.`:'Dengeli gelişim için önce düşük seviyeli mülklere bina ekle.';
   }
   const next=!max&&a.owner!==null&&!a.mortgaged;
   details=`<label>Seviye ${a.level} / ${RULES.maxLevel}<progress max="${RULES.maxLevel}" value="${a.level}"></progress></label>
    <div class="deed-values">${value(next?'Kira → sonraki':'Güncel kira',rent(s,id)+' k'+(next?' → '+previewRent(s,id,{level:a.level+1})+' k':''))}${max?'':value('Bina maliyeti',cost+' k')}</div>`;
   const model=a.level>=4?landmark(s,id):undefined;
   if(model)details+=`<div style="display:flex;align-items:center;gap:8px"><img width="58" height="58" alt="" src="${model.iso}"><strong>5. seviye · ${model.name}</strong></div>`;
   if(!max)buttons=action('Bina ekle','build',!!reason);
   if(a.level)buttons+=action('Bina sat · +'+buildingSaleValue(t.group)+' k','sell',!canChange(s,id,-1),false);
  }else{
   const amount=mortgageValue(id),cost=releaseCost(id);
   const normal=previewRent(s,id,{mortgaged:false});
   details=`<div class="deed-values">${value('İpotek getirisi','+'+amount+' k')}${value('Kaldırma bedeli','−'+cost+' k')}</div>
    <p>${a.owner===null?'İpotekliyken kira alınmaz.':a.mortgaged?`İpotekli · Kira 0 k → ${normal} k`:`Kira ${normal} k → 0 k`}</p>`;
   if(!reason)reason=a.mortgaged?(player.cash<cost?'İpoteği kaldırmak için nakit yetersiz.':''):canMortgage(s,id)?'':'Önce ilgili binaları sat.';
   buttons=a.mortgaged?action('İpoteği kaldır · −'+cost+' k','unmortgage',!!reason):action('İpotek et','panel-ask',!!reason);
   if(!reason&&!a.mortgaged)buttons+=`<div class="panel-confirm" hidden data-id="${id}" data-version="${s.version}" data-owner="${s.active}">
    <p id="panel-question">${name} ipotek edilsin mi? Kasana ${amount} k eklenir. İpotek kalkana kadar kira alamazsın.</p>
    ${btn('İptal','panel-cancel','aria-describedby="panel-question"')}
    ${btn('İpoteği onayla','panel-confirm','aria-describedby="panel-question"','primary')}</div>`;
  }
  body=`<div class="deed management-deed" style="--deed-color:${t.group?groupColors[t.group]:'#b9ac80'}">
   <div class="deed-band"><span>${esc(kinds[t.kind])}</span><span>${t.group?groupName(s,t.group):'Kare '+id}</span></div>
   <div class="deed-heading"><div><h3>${name}</h3><div class="deed-owner">${a.owner===null?'Sahipsiz':esc(s.players[a.owner].name)}</div></div>${deedArt(t.kind,t.group)}</div>
   <div class="management-body">${details}${reason?`<p>${reason}</p>`:''}${buttons}</div></div>`;
 }
 return `<div class="mp-tabs">${tabs.map(([key,label])=>btn(label,'tab',`data-tab="${key}" aria-pressed="${tab===key}"`)).join('')}</div>${body}`;
}
function myPropertyAccess(s:PublicState,owner:number){
 if(seat!==undefined&&disconnected)return 'Bağlantının geri gelmesini bekle';
 if(owner!==s.active)return 'Kendi sıranı bekle';
 return '';
}
function myProperties(s:PublicState){
 const owner=seat??s.active,access=myPropertyAccess(s,owner);
 const groups=new Map<string,(typeof BOARD)[number][]>();
 for(const tile of BOARD){
  if(!tile.price)continue;
  const key=tile.kind+':'+tile.group;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key)!.push(tile);
 }
 const card=(t:(typeof BOARD)[number])=>{
  const id=t.id,release=s.assets[id].mortgaged,name=esc(tileName(s,id));
  const amount=release?releaseCost(id):mortgageValue(id);
  const reason=access||(s.phase!=='manage'&&(release||s.phase!=='debt')?'Yönetim aşamasını bekle':
   release?(s.players[owner].cash<amount?'Yetersiz nakit':''):
   canMortgage(s,id)?'':'Önce ilgili binaları sat');
  const action=release?'unmortgage':'request-mortgage';
  const income=release?'<span class="mortgage-stamp">İpotekli</span>Kira alınmaz':`<small>GÜNCEL KİRA</small><strong>${rent(s,id)} k</strong>`;
  return `<article>
   <button class="property-front deed" data-action="flip-property" data-id="${id}" aria-label="${name} · Finans yüzünü göster" aria-describedby="income-${id}">
    <span class="property-title deed-heading">${name}</span><span class="income deed-values" id="income-${id}">${income}</span>
   </button>
   <div class="property-back" hidden>
    <button class="property-title" data-action="flip-property" aria-label="${name} · Ön yüze dön">${name}</button>
    <div class="finance-face"><strong>${release?'−':'+'}${amount} k</strong>
    ${btn(release?'İpoteği kaldır':'İpotek et',action,'data-id="'+id+'" '+(reason?'disabled':''))}
    <small>${reason}</small></div>
    <div class="mortgage-check" hidden data-version="${s.version}" data-owner="${owner}" data-id="${id}">
     <div id="check-${id}">İpotek edilsin mi? Kasana <b>${amount} k</b> eklenir. İpotek kalkana kadar kira alamazsın.</div>
     <div><button data-action="cancel-mortgage" aria-describedby="check-${id}">İptal</button>
     <button data-action="confirm-mortgage" aria-label="İpoteği onayla · ${name}" aria-describedby="check-${id}">İpoteği onayla</button></div>
    </div>
   </div>
  </article>`;
 };
 const cards=Array.from(groups.values(),tiles=>{
  const owned=tiles.filter(t=>s.assets[t.id].owner===owner);
  if(!owned.length)return '';
  const {group,kind}=tiles[0];
  return `<div class="property-set" style="--band:${group?groupColors[group]:'#b9ac80'};--deed-color:var(--band)">
   <h4>${group?groupName(s,group):esc(kinds[kind])} · ${owned.length}/${tiles.length}${owned.length===tiles.length?' · Tam set':''}</h4>
   <div>${owned.map(card).join('')}</div></div>`;
 }).join('');
 if(!cards&&seat===undefined)return '';
 return `<section class="my-properties" aria-label="Mülklerim"><h3>Mülklerim</h3><div>${cards||'<p class="muted tiny">Henüz mülkün yok.</p>'}</div></section>`;
}
function render(){if(!state){setup();return}document.title='MasaPort · Property Empire';const s=state,p=s.players[s.active],a=s.assets[selected],tile=BOARD[selected],phase=s.phase;const current=phase==='auction'?s.players[seat??s.auction!.next]:p;let controls='';
 if(!root.classList.contains('mp-game'))window.scrollTo(0,0);
 const purchaseDecision=phase==='buy'&&(seat===undefined||seat===s.active&&!disconnected);
 root.className='mp-game '+s.map+(phase==='auction'&&wideAuction?' expanded':'')+(purchaseDecision?' purchase-phase':'');
 refreshUX();
 const form=root.querySelector<HTMLFormElement>('#trade-dialog[open] form');
 const draft=form?{from:Number(form.dataset.from),id:Number(form.dataset.offer),trade:getTrade()}:null;
 if(phase==='opening')controls=openingHTML(s);
 if(purchaseDecision)controls=groupInfo(s,p.pos,s.active)+`<p class="tiny">Alım sonrası güncel kira ${previewRent(s,p.pos,{owner:s.active})} k</p>`;
 if(phase==='auction'){const au=s.auction!;controls=`<div class="auction-live"><p class="eyebrow">MÜLK MÜZAYEDESİ</p><h3>${esc(tileName(s,au.tile))}</h3><div class="auction-amount"><span>${au.leader===null?'Henüz teklif yok':'Lider: '+esc(s.players[au.leader].name)+' · '+au.bid+' k'}</span></div><div class="bid-status">${s.players.map(x=>`<span class="${seat===undefined&&x.id===au.next?'next':''}">${esc(x.name)} · ${x.out?'İflas':au.passed.includes(x.id)?'Pas':x.id===au.leader?'Lider':x.cash<=au.bid?'Bütçe yetersiz':'Aktif'}</span>`).join('')}</div><p class="tiny"><b>${seat===undefined?'Teklif sırası: ':'<strong id="auction-clock"></strong> · Ortak teklif: '}${esc(current.name)}</b> · Nakit ${current.cash}</p></div>`;}
 if(phase==='manage')controls='<p class="muted tiny">Mülklerini seçerek yönetebilir veya takas teklif edebilirsin.</p>';
 if(phase==='debt')controls=debtHTML(s,seat===undefined||seat===current.id&&!disconnected);
 if(phase==='finished'){
  const {reason,winners,completedRounds}=s.result!;
  const names=winners.map(id=>esc(s.players[id].name)).join(', ');
  const title=winners.length>1?`Beraberlik · ${names} birlikte kazandı!`:winners.length?`${names} kazandı!`:'Sonuçsuz oyun';
  const cause=reason==='cancelled'?'Yeterli oyuncu kalmadı. Maç başlamadı.':reason==='timeLimit'?'Maç süresi doldu':reason==='roundLimit'?'Tur sınırına ulaşıldı':reason==='lastPlayer'?'Son oyuncu kaldı':'Oyuncu kalmadı';
  controls=`<div class="result-heading ${winners.length&&!reduced()?'ux-victory':''}"><h2>${title}</h2><p>${cause} · ${completedRounds} tam tur</p></div>`+resultDetails(s);
 }
 const models=s.assets.map((a,i)=>a.level===5?landmark(s,i):undefined);
 const topViews=camera==='flat'?models.map((m,i)=>{
  if(!m)return '';
  const [row,col]=pos(i),neighbor=landmarkCornerNeighbor(i),crowded=neighbor!==null&&s.assets[neighbor].level>0,placement=landmarkPlacement(i,crowded);
  const inset=(n:number)=>Math.min(10,Math.max(2,n));
  const tx=(m.topOffset[0]+(placement.flat[0]-(inset(col)-.5))*100)/m.topSize*100,ty=(m.topOffset[1]+(placement.flat[1]-(inset(row)-.5))*100)/m.topSize*100;
  return `<img data-model="${m.key}" data-model-tile="${i}" data-ground-c="${placement.flat[0]}" data-ground-r="${placement.flat[1]}" alt="" src="${m.top}" style="grid-row:${inset(row)};grid-column:${inset(col)};width:${m.topSize}%;height:${m.topSize}%;min-width:0;min-height:0;object-fit:contain;z-index:1;pointer-events:none;place-self:center;transform:translate(${tx}%,${ty}%)">`;
 }).join(''):'';
 const board=BOARD.map(t=>{const [r,c]=pos(t.id),asset=s.assets[t.id],owner=asset.owner===null?null:s.players[asset.owner];return `<button class="tile ${models[t.id]?"model-tile":""} ${selected===t.id?'selected':''}" data-tile="${t.id}" style="grid-row:${r};grid-column:${c};--group:${groupColors[t.group]};" aria-label="${esc(tileName(s,t.id))}, kare ${t.id}${models[t.id]?", "+models[t.id]?.name:""}${t.price?", liste fiyatı "+t.price+" k":""}${owner?`, sahibi ${owner.id+1}. oyuncu ${esc(owner.name)}`:''}"><span class="stripe"></span><small>${t.id} ${t.group?'G'+t.group:''}</small><b>${esc(tileName(s,t.id))}</b>${owner&&t.price?`<small class="price-band" style="background:${colors[owner.id]}"></small>`:`<small>${t.price?t.price+" k":""}</small>`}${asset.level&&!models[t.id]?`<small>S${asset.level}</small>`:""}<span class="pawns">${s.players.filter(x=>!x.out&&x.pos===t.id).map(x=>`<span class="flat-pawn" data-pawn="${x.id}" data-pawn-model="${pawnFor(x)}" title="${esc(x.name)} · ${pawnLabel(pawnFor(x))}">${pawnPreview(pawnFor(x),x.id,x.id===s.active,'flat')}</span>`).join('')}</span></button>`}).join('');
 const incoming:string[]=[];
 const offers=offerPanel(s,incoming);
 const priorityOffer=!['auction','debt','buy','choice'].includes(phase);
 const decisions=incoming.length?`<section class="panel trade-inbox" aria-label="Takas kararları"><p class="eyebrow">TAKAS · ${incoming.length}</p>${incoming.join('')}</section>`:'';
 const turnId=phase==='auction'&&seat!==undefined?null:current.id;
 const canManage=phase==='manage'&&(seat===undefined||seat===s.active&&!disconnected);
 if(seat!==undefined&&phase!=='finished'&&(seat!==current.id||disconnected)){
  const waiting=`<p class="muted">Sıra ${esc(current.name)} adlı oyuncuda.</p>`;
  controls=waiting+(phase==='debt'||phase==='opening'||phase==='auction'?controls:'');
 }
 const dock=turnDockPlan(s,seat,!!disconnected,!!offers);
 const dockButton=(a:DockAction,main=false)=>btn(a.label,a.type,a.disabled?'disabled':'',main?'primary turn-main-action'+(['roll','startRoll'].includes(a.type)?' roll-action':'')+(a.danger?' danger':''):'turn-side-action');
 const mainAction=dock.main?dockButton(dock.main,true):`<span class="turn-dock-placeholder" role="status">${purchaseDecision?'Mülk kartından seçim yap':phase==='debt'?'Borç işlemlerini tamamla':''}</span>`;
 const bidControls=dock.auction?`<div class="turn-bid-controls"><label for="bid">Yeni teklif (${dock.auction.min}–${dock.auction.max})</label><div><input id="bid" type="number" min="${dock.auction.min}" max="${dock.auction.max}" step="1" value="${dock.auction.min}">${dock.auction.presets.map(p=>btn(p.label,'bid-preset',`data-amount="${p.value}" ${p.disabled?'disabled':''}`,'turn-bid-preset')).join('')}</div></div>`:'';
 const leftActions=bidControls+dock.left.map(a=>dockButton(a)).join(''),rightActions=dock.right.map(a=>dockButton(a)).join('');
 const wallet=s.players[seat??current.id];
 const delta=wallet&&changes[wallet.id];
 const balance=wallet?`<div class="cash-total"><small>${seat===undefined?esc(wallet.name):'Sen'} · Nakit</small><strong>${wallet.cash} k</strong>${delta?`<span role="status">${delta>0?'+':''}${delta} k · ${esc(effect)}</span>`:''}</div>`:'';
 const firstRoll=phase==='roll'&&s.startDice.length>0&&s.round===1&&!s.dice.length&&s.active===s.order[0];
 if(phase==='auction')controls=btn(wideAuction?'Daralt':'Genişlet','auction-size')+controls;
 const timed=s.startedAtMs!==null&&phase!=='finished';
 if(!timed&&seat===undefined){clearInterval(ticker);ticker=undefined}
 if(timed&&!ticker)ticker=window.setInterval(updateClock,250);
 const scroll=root.querySelector('.board-scroll');const sx=scroll?.scrollLeft||0,sy=scroll?.scrollTop||0;root.innerHTML=`${mpNavbar({variant:'property',sub:s.map==='tr'?'Türkiye Edition':'Dünya Edition'})}<div class="mp-game-controls" role="region" aria-label="Oyun kontrolleri"><div class="tag">${seat===undefined?'':'<strong id="turn-clock"></strong> '}${phase==='opening'?'Başlangıç sırası':`Tur ${s.round} · ${s.settings?modeNames[s.settings.mode]:'Piyasa %'+marketPercent(s)}`}${timed?'<br><strong id="match-clock" role="timer"></strong>':''}</div><div class="header-actions"><button data-action="sound" aria-pressed="${sound}">${sound?'♪ Ses açık':'♪ Ses kapalı'}</button>${btn('Takip et','camera-follow')}${btn('Rehber','rules')}</div></div><div class="layout"><aside class="mp-players">${balance}<section class="panel"><p class="eyebrow">OYUNCULAR</p>${s.order.map(id=>s.players[id]).map(x=>`<div data-player-id="${x.id}" class="player ${x.id===turnId?'current':''}"><span class="player-miniature" title="${pawnLabel(pawnFor(x))}">${pawnPreview(pawnFor(x),x.id,x.id===turnId)}</span><span>${esc(x.name)} ${x.id===turnId&&!x.out?(phase==='auction'?' · Teklif sırası':' · Sırada'):''} ${seat===undefined?'':`<small class="tiny" data-peer="${x.id}">${peer(x.id)}</small>`} ${x.out?'(Elendi)':x.jailed?'(Gözaltı)':''}</span><strong>${wallet?.id===x.id?'':x.cash}${wallet?.id!==x.id&&changes[x.id]?`<small class="cash-change ${changes[x.id]>0?'gain':'loss'}">${changes[x.id]>0?'+':''}${changes[x.id]}</small>`:''}</strong></div>`).join('')}</section><details class="turn-details"><summary>Portföy</summary><section class="panel portfolio-panel"><p class="eyebrow">OYUNCU PORTFÖYLERİ</p>${s.players.map(x=>portfolioHTML(s,x.id)).join('')}<p class="muted tiny">Servet = nakit + tahmini tasfiye değeri − mevcut borç. Galibiyet koşulu değişmez.</p></section></details><section class="panel history"><p class="eyebrow">OYUN GEÇMİŞİ</p>${s.log.slice(-10).reverse().map(x=>`<p>${esc(x)}</p>`).join('')}</section></aside><section class="table-area"><div class="table-toolbar"><div><span class="eyebrow">OYUN MASASI</span><span class="muted tiny"> · ${s.map==='tr'?'Türkiye':'Dünya'}</span></div><div class="camera-tools"><button data-action="camera-iso" aria-pressed="${camera==='iso'}">İzometrik</button><button data-action="camera-flat" aria-pressed="${camera==='flat'}">Üstten</button><button data-action="zoom" aria-pressed="${zoom}">${zoom?'Görünümü sıfırla':'+ Yakınlaş'}</button>${zoom?[['←','-1','0','Sola'],['→','1','0','Sağa'],['↑','0','-1','Yukarı'],['↓','0','1','Aşağı']].map(([glyph,x,y,label])=>btn(glyph,'pan',`data-x="${x}" data-y="${y}" aria-label="${label} kaydır"`)).join(''):''}</div></div><div class="turn-strip"><div class="turn-player"><b role="status">${phase==='auction'?(seat===undefined?'Teklif sırası: ':'Ortak teklif · '):''}${esc(current.name)}${firstRoll?" başlıyor":""}</b></div>${balance}</div><div class="board-scroll ${zoom?'zoomed':''}">${camera==='iso'?renderIsometric(s,selected):`<div class="board">${board}${topViews}<div class="center"><div class="board-center-brand"><p class="eyebrow">MASAPORT / ${s.map==='tr'?'TÜRKİYE':'DÜNYA'}</p><h1 class="board-title">PROPERTY EMPIRE</h1><p class="board-center-tagline">ŞEHRİN KADERİ SENİN ELİNDE</p></div><div class="dice-stage"></div></div></div>`}</div><div class="tile-readout" role="status">${esc(tileName(s,selected))}${tile.price?" · "+tile.price+" k":""}</div><div class="table-caption turn-dock" role="group" aria-label="Tur işlemleri"><div class="turn-dock-side turn-dock-left">${leftActions||`<span class="table-caption-status"><i class="status-dot"></i> ${seat===undefined?'Yerel oyun':'Özel oda · Sen '+esc(s.players[seat].name)} · ${s.players.filter(x=>!x.out).length} aktif oyuncu</span>`}</div><div class="turn-dock-main">${mainAction}</div><div class="turn-dock-side turn-dock-right">${rightActions||'<span class="table-caption-hint">Bir kare seçerek ayrıntıları gör</span>'}</div></div>${myProperties(s)}</section><aside class="mp-actions ${panelExpanded?'':'ux-collapsed'}">${purchaseDecision?propertyCard(s,p.pos,'purchase'):''}${priorityOffer?decisions:''}<section class="panel">${btn(panelExpanded?'Ayrıntıları daralt':'Ayrıntıları genişlet','panel-size',`aria-expanded="${panelExpanded}"`)}${purchaseDecision?'':`<p class="eyebrow">${({'opening':'Başlangıç zarı','roll':'Zar','buy':'Satın alma','auction':'Müzayede','manage':'Yönetim','choice':'Kart seçimi','debt':'Borç','trade':'Ticaret','finished':'Sonuç'})[phase]}</p>`}${effect?`<div class="action-feedback" role="status">${esc(effect)}</div>`:''}${eventCard?cityEventHTML(eventCard):''}${seat===undefined?'':'<div id="afk">'+afkPanel()+'</div><span id="reconnect-clock"></span>'}${controls}${priorityOffer?'':decisions}<div class="ux-optional"><details class="turn-details"><summary>Ayrıntılar · Kurallar ve ekonomi</summary>${firstRoll?openingHTML(s):""}${hint(s)}${economyPanel(s)}</details></div><p class="error" role="alert">${esc(disconnected||error)}</p></section>
 ${purchaseDecision&&selected===p.pos?'':`<section class="panel mp-deed"><p class="eyebrow">KARE ${selected}</p>${management(s,selected,canManage)}</section>`}
 <div class="ux-optional">${offers}${seat===undefined?'':chatPanel()}</div></aside></div><footer>${seat===undefined?'Yerel oyun · Sayfayı kapatır veya yenilersen oyun kaybolur.':'MasaPort · Özel oda'}</footer>`;updateClock();root.dataset.version=String(s.version);const nextScroll=root.querySelector('.board-scroll');if(nextScroll){nextScroll.scrollLeft=sx;nextScroll.scrollTop=sy;if(focusBoard){const target=nextScroll.querySelector(`[data-tile="${selected}"]`);if(target){const a=target.getBoundingClientRect(),b=nextScroll.getBoundingClientRect();nextScroll.scrollLeft+=(a.left+a.width/2)-(b.left+b.width/2);nextScroll.scrollTop+=(a.top+a.height/2)-(b.top+b.height/2)}}}focusBoard=false;
 if(delta){
  const notices=root.querySelectorAll('.cash-total [role=status]');
  window.setTimeout(()=>notices.forEach(note=>note.remove()),3000);
 }
 diceStage().setAttribute('aria-live','polite');
 if(lastDice.length)diceStage().innerHTML=rollResult(lastDice);
 const sender=root.querySelector<HTMLSelectElement>('#trade-from');
 if(sender)choiceCards(sender,true);
 if(seat===undefined)readySeat=expectedSeat(s);
 if(draft&&!disconnected&&phase!=='finished'&&!s.players[draft.from].out&&!s.players[draft.trade.to].out){
  const previous=s.offers.find(t=>t.id===draft.id);
  if(draft.id&&!previous)return;
  openTrade(draft.from,previous);
  const d=root.querySelector<HTMLDialogElement>('#trade-dialog')!;
  const to=d.querySelector<HTMLSelectElement>('#trade-to')!;
  to.value=String(draft.trade.to);to.dispatchEvent(new Event('change',{bubbles:true}));
  for(const side of ['give','take'] as const){
   const card=d.querySelector<HTMLInputElement>('[name='+side+'Card]');
   if(card)card.checked=draft.trade.card===side;
   d.querySelector<HTMLInputElement>('#'+side+'Cash')!.value=String(side==='give'?draft.trade.giveCash:draft.trade.takeCash);
   d.querySelectorAll<HTMLInputElement>('input[name='+side+']').forEach(input=>input.checked=draft.trade[side].includes(Number(input.value)));
  }
  updateTradeSummary();
 }
}
root.addEventListener('click',async e=>{if(busy)return;const b=(e.target as Element).closest<HTMLElement>('button,[data-tile]');if(!b)return;if(b.dataset.tile!==undefined){selected=Number(b.dataset.tile);propertyTab='general';error='';render();root.querySelector('.mp-deed')?.scrollIntoView({block:'nearest'});return}const type=b.dataset.action;if(!type)return;if(type==='rematch'){connection?.rematch();return}if(type==='games'){document.getElementById('games')?.scrollIntoView();return}
 if(b.closest('.mp-switch')){
  const fields=()=>root.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('form :is(input,textarea,select)[id]');
  fields().forEach(f=>entryDrafts.set(f.id,f instanceof HTMLInputElement&&f.type==='checkbox'?f.checked:f.value));
  if(connection)leaveOnline();
  if(type==='local')localSetup();else onlineMenu('',undefined,type==='join');
  fields().forEach(f=>{
   const value=entryDrafts.get(f.id);
   if(value===undefined)return;
   if(typeof value==='boolean')(f as HTMLInputElement).checked=value;else f.value=value;
   if(f.id!=='nickname'&&f.id!=='room-code')f.dispatchEvent(new Event('input',{bubbles:true}));
  });
  root.querySelector<HTMLElement>(type==='join'?'#room-code':type==='online'?'#nickname':'.seat-list input')?.focus({preventScroll:true});
  return;
 }
 if(type==='local'){if(connection)leaveOnline();localSetup();return}
 if(type==='rules'){
  root.insertAdjacentHTML('beforeend',ruleSheet);
  const d=root.querySelector<HTMLDialogElement>('.mp-rules')!;
  d.setAttribute('aria-label','Property Empire rehberi');
  const search=document.createElement('input');search.type='search';search.placeholder='Rehberde ara';search.setAttribute('aria-label','Rehberde ara');
  const results=document.createElement('div');results.setAttribute('aria-live','polite');
  d.replaceChildren(d.firstElementChild!,search,results);
  const filter=()=>{
   const query=search.value.trim().toLocaleLowerCase('tr');
   results.innerHTML=guideEntries.filter(entry=>entry.join(' ').toLocaleLowerCase('tr').includes(query))
    .map(([title,body])=>`<section><h3>${title}</h3><p>${body}</p></section>`).join('')||'<p>Sonuç bulunamadı.</p>';
   if(state?.settings)results.insertAdjacentHTML('afterbegin',`<p>${modeDescription(state.settings)}</p>`);
  };
  search.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();d.close()}});search.addEventListener('input',filter);filter();d.onclose=()=>{d.remove();b.focus()};d.showModal();search.focus();return;
 }

 if(type==='panel-size'){panelExpanded=!panelExpanded;render();root.querySelector<HTMLElement>('[data-action=panel-size]')?.focus();return}
 if(type==='result-tab'){resultTab=b.dataset.tab!;render();root.querySelector<HTMLElement>('[data-action=result-tab][aria-pressed=true]')?.focus();return}
 if((type==='local-replay'||type==='local-reconfigure')&&state){
  const old=state;
  setup();
  if(type==='local-reconfigure'){
   game=null;state=null;localPawnChoices=old.players.map(pawnFor);localSetup();
   const names=root.querySelector<HTMLTextAreaElement>('#names')!;
   names.value=old.players.map(p=>p.name).join('\n');names.dispatchEvent(new Event('input',{bubbles:true}));
   const map=root.querySelector<HTMLSelectElement>('#map')!;map.value=old.map;map.dispatchEvent(new Event('input',{bubbles:true}));
   if(old.settings){
    const set=(id:string,value:string)=>{
     const field=root.querySelector<HTMLInputElement>('#local-'+id)!;
     field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));
    };
    const settings=old.settings;
    set('mode',settings.mode);
    if(settings.mode==='custom'){
     set('base',settings.base);set('dev',settings.development);
     root.querySelector<HTMLInputElement>('#local-auction')!.checked=settings.mandatory;
     root.querySelector<HTMLInputElement>('#local-park')!.checked=settings.park;
     set('end',settings.timeLimitMs?'time':settings.roundLimit?'round':'last');
     set('limit',String(settings.timeLimitMs?settings.timeLimitMs/1000:settings.roundLimit??''));
    }
   }
  }else{
   game=startLocal(old.players.map(p=>p.name),old.map,old.settings??old.market,undefined,
    old.settings?undefined:old.roundLimit??undefined,old.settings?undefined:old.timeLimitMs??undefined,old.players.map(pawnFor));
   state=game.snapshot();selected=0;lastDice=[];eventCard=effect=error='';changes={};render();
  }
  return;
 }
 if(type==='close-rules'){root.querySelector<HTMLDialogElement>('.mp-rules')?.close();return}
 if(type==='pan'){
  manualCamera=true;
  root.querySelector('.board-scroll')?.scrollBy({left:Number(b.dataset.x||0)*90,top:Number(b.dataset.y||0)*90});
  return;
 }
 if(type==='camera-follow'&&state){manualCamera=false;focusBoard=true;selected=state.players[state.active].pos;render();return}
 if(type==='request-mortgage'||type==='cancel-mortgage'||type==='confirm-mortgage'){
  const card=b.closest('.my-properties article');
  const check=card?.querySelector<HTMLElement>('.mortgage-check');
  if(!card||!check||!state||!b.getClientRects().length)return;
  const face=card.querySelector<HTMLElement>('.finance-face')!;
  const tile=Number(check.dataset.id);
  if(type==='cancel-mortgage'){
   check.hidden=true;face.hidden=false;
   face.querySelector<HTMLButtonElement>('button')!.focus();return;
  }
  const owner=Number(check.dataset.owner);
  if(Number(check.dataset.version)!==state.version||owner!==(seat??state.active)||myPropertyAccess(state,owner)||
     !['manage','debt'].includes(state.phase)||!canMortgage(state,tile)){render();return}
  if(type==='request-mortgage'){
   face.hidden=true;check.hidden=false;
   check.querySelector<HTMLButtonElement>('[data-action=cancel-mortgage]')!.focus();return;
  }
  if(check.hidden||e.detail>1)return;
  check.hidden=true;
  void act('mortgage',{tile});return;
 }
 if(type==='unmortgage'&&b.closest('.my-properties')){
  const tile=Number(b.dataset.id),owner=seat??state?.active;
  if(state&&owner!==undefined&&!myPropertyAccess(state,owner)&&state.phase==='manage'&&state.assets[tile]?.owner===owner&&
     state.assets[tile].mortgaged&&state.players[owner].cash>=releaseCost(tile)&&b.getClientRects().length)void act('unmortgage',{tile});
  return;
 }
 if(type==='flip-property'){
  const card=b.closest('article')!,back=b.classList.contains('property-front');
  if(back){
   selected=Number(b.dataset.id);propertyTab='general';
   const left=root.querySelector('.my-properties>div')!.scrollLeft;
   focusBoard=true;render();
   root.querySelector('.my-properties>div')!.scrollLeft=left;
  }
  const target=back?root.querySelector<HTMLElement>('.property-front[data-id="'+selected+'"]')!.closest('article')!:card;
  const front=target.querySelector<HTMLButtonElement>('.property-front')!;
  const reverse=target.querySelector<HTMLElement>('.property-back')!;
  reverse.querySelector<HTMLElement>('.mortgage-check')!.hidden=true;
  reverse.querySelector<HTMLElement>('.finance-face')!.hidden=false;
  front.hidden=back;reverse.hidden=!back;
  (back?reverse.querySelector('button')!:front).focus({preventScroll:true});
  if(!reduced())target.animate([{transform:'rotateY(65deg)'},{transform:'rotateY(0)'}],{duration:160});
  return;
 }
 if(type==='panel-ask'||type==='panel-cancel'||type==='panel-confirm'){
  const panel=b.closest('.management-body');
  const check=panel?.querySelector<HTMLElement>('.panel-confirm');
  const ask=panel?.querySelector<HTMLButtonElement>('[data-action=panel-ask]');
  if(!check||!ask||!state||!b.getClientRects().length)return;
  if(type==='panel-cancel'){
   check.hidden=true;ask.hidden=false;ask.focus();return;
  }
  if(propertyTab!=='finance'||selected!==Number(check.dataset.id)||state.phase!=='manage'||
     state.version!==Number(check.dataset.version)||state.active!==Number(check.dataset.owner)||
     (seat!==undefined&&(seat!==state.active||disconnected))||!canMortgage(state,selected)){render();return}
  if(type==='panel-ask'){
   ask.hidden=true;check.hidden=false;
   check.querySelector<HTMLButtonElement>('[data-action=panel-cancel]')!.focus();return;
  }
  if(check.hidden||e.detail>1)return;
  check.hidden=true;void act('mortgage',{tile:selected});return;
 }
 if(type==='tab'){propertyTab=b.dataset.tab!;render();root.querySelector<HTMLButtonElement>('.mp-tabs [aria-pressed=true]')?.focus();return}
 if(type==='auction-size'){wideAuction=!wideAuction;render();root.querySelector('.auction-live')?.scrollIntoView({block:'nearest'});return}
 if(type==='online'||type==='join'){onlineMenu('',undefined,type==='join');document.getElementById(type==='join'?'room-code':'nickname')?.focus();return}
 if(['ready','copy','start'].includes(type))return;
 if(type==='home'){
  if((connection||state)&&state?.phase!=='finished'){
   const online=seat!==undefined||connection;
   const ok=online
    ?await mpConfirm(b,'Odadan ayrıl?','Odadan kalıcı olarak ayrılmak istiyor musun?','Odadan ayrıl','Odada kal')
    :await mpConfirm(b,'Masadan ayrıl?','Yerel oyun kaybolacak. Masadan ayrılmak istiyor musun?','Masadan ayrıl','Oyunda kal');
   if(!ok)return;
  }
  leaveOnline();game=null;state=null;error='';eventCard='';propertyTab='general';wideAuction=false;setup();return
 }
 if(type==='settings'){openSettings();root.querySelector('#settings-dialog')?.addEventListener('close',()=>b.focus(),{once:true});return}if(type==='close-settings'){document.querySelector<HTMLDialogElement>('#settings-dialog')?.close();return}if(type==='reaction'){connection?.write({type,text:b.dataset.emoji});return}
 if(type==='vote'){connection?.write({type,gameId:presence?.gameId,target:Number(b.dataset.target),epoch:Number(b.dataset.epoch)});return}
 if(type==='show-properties'){
  const card=root.querySelector<HTMLElement>('.my-properties article');
  const face=Array.from(card?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[]).find(button=>button.getClientRects().length);
  card?.scrollIntoView({block:'center'});
  face?.focus({preventScroll:true});
  return;
 }
 if(type==='open-trade'||type==='manage-trade'){openTrade(seat??Number(root.querySelector<HTMLSelectElement>('#trade-from')!.value));return}
 if(b.dataset.offer&&state){
  const t=state.offers.find(x=>x.id===Number(b.dataset.offer));
  if(!t)return;
  if(type==='counter'){openTrade(t.to,t);return}
  const actor=type==='retract'?t.from:t.to;
  if(type==='accept'){
   const snapshot=state,connectedSeat=seat;
   if(busy||disconnected||tradeBlock(snapshot,t)||(connectedSeat!==undefined&&connectedSeat!==actor))return;
   const summary=document.createElement('section');
   summary.className='mp-trade-confirm-summary';
   summary.setAttribute('aria-label','Takas özeti');
   for(const side of ['take','give'] as const){
    const box=document.createElement('div'),label=document.createElement('strong'),items=document.createElement('ul');
    label.textContent=side==='take'?'Veriyorsun · '+snapshot.players[t.from].name:'Alıyorsun · '+snapshot.players[t.from].name;
    const lines=[((side==='take'?t.takeCash:t.giveCash)+' kredi'),...t[side].map(id=>tileName(snapshot,id)+(snapshot.assets[id].mortgaged?' · ipotekli':'')),...(t.card===side?['Hapis çıkış kartı']:[])];
    for(const line of lines){const item=document.createElement('li');item.textContent=line;items.append(item)}
    box.append(label,items);summary.append(box);
   }
   if(!await mpConfirm(b,'Takası onayla?',snapshot.players[actor].name+' olarak bu takası onaylıyorsun.','Takası onayla','İptal',summary))return;
   if(state!==snapshot||seat!==connectedSeat||busy||disconnected||tradeBlock(state,t))return;
  }

  void act(type as Action['type'],{offerId:t.id},actor);return
 }
 if(type==='close-trade'){document.querySelector<HTMLDialogElement>('#trade-dialog')?.close();return}if(type==='bid-preset'){const field=document.querySelector<HTMLInputElement>('#bid');if(field)field.value=b.dataset.amount!;return}if(type==='sound'){sound=!sound;if(!sound)audioCache.forEach(a=>a.pause());else playSound('ui-click');savePrefs();render();return}if(type==='camera-iso'||type==='camera-flat'||type==='zoom'){manualCamera=true;if(type==='zoom'){zoom=!zoom;manualCamera=zoom;}else camera=type==='camera-iso'?'iso':'flat';focusBoard=true;savePrefs();render();return}if(type==='reset'){if(state?.phase==='finished'||await mpConfirm(b,'Oyunu kapat?','Mevcut oyun kapatılsın mı?','Oyunu kapat','Oyunda kal')){game=null;state=null;error='';lastDice=[];eventCard='';setup()}return}if(type==='bankrupt'){
 const snapshot=state;
 if(!await mpConfirm(b,'İflas ilan et?','İflas geri alınamaz. Tüm yasal kaynaklarınız alacaklıya aktarılacak, mülkleriniz devredilecek ve oyundan eleneceksiniz. İflas ilan edilsin mi?','İflas ilan et')||state!==snapshot||busy)return;
}if(type==='bid')act('bid',{amount:Number((document.getElementById('bid') as HTMLInputElement).value)});else act(type as Action['type'],b.dataset.id!==undefined?{tile:Number(b.dataset.id)}:{})});
root.addEventListener('keydown',e=>{if(busy){e.preventDefault();return}const t=(e.target as Element).closest<SVGElement>('svg [data-tile]');if(t&&(e.key==='Enter'||e.key===' ')){e.preventDefault();const id=t.getAttribute('data-tile');if(id!==null){selected=Number(id);propertyTab='general';error='';render();root.querySelector<SVGElement>(`svg [data-tile="${id}"]`)?.focus()}}});
root.addEventListener('submit',e=>{e.preventDefault();if(busy)return;const f=e.target as HTMLFormElement;const val=(id:string)=>(document.getElementById(id) as HTMLInputElement).value;if(f.id==='chat-form'){
 const input=f.querySelector('input')!;
 connection?.write({type:'chat',text:input.value});draftMessage=input.value='';return
 }
 if(f.id==='settings-form'){sound=(document.getElementById('pref-sound') as HTMLInputElement).checked;prefs.volume=Number(val('pref-volume'))/100;camera=val('pref-camera') as 'iso'|'flat';const checked=(id:string)=>(document.getElementById(id) as HTMLInputElement).checked;
 prefs.motion=val('pref-speed') as typeof prefs.motion;
 prefs.music=checked('pref-music');prefs.musicVolume=Number(val('pref-music-volume'))/100;
 prefs.vibration=checked('pref-vibration');prefs.hints=checked('pref-hints');prefs.textScale=Number(val('pref-text'));
 prefs.graphics=val('pref-graphics') as typeof prefs.graphics;refreshUX();if(!sound)audioCache.forEach(a=>a.pause());savePrefs();document.querySelector<HTMLDialogElement>('#settings-dialog')?.close();if(state){render();root.querySelector<HTMLButtonElement>('.mp-nav-settings')?.focus({preventScroll:true})}return}if(f.id==='setup'){try{const rows=val('names').split('\n').map((name,id)=>({name:name.trim(),pawn:localPawnChoices[id]??defaultPawn(id)})).filter(p=>p.name);game=startLocal(rows.map(p=>p.name),val('map') as 'tr'|'world',readMode('local'),undefined,undefined,undefined,rows.map(p=>p.pawn));state=game.snapshot();selected=0;error='';lastDice=[];eventCard='';changes={};effect='';focusBoard=true;render()}catch(e){document.getElementById('setup-error')!.textContent=(e as Error).message}}else if(f.id==='trade'){const id=Number(f.dataset.offer),from=Number(f.dataset.from);

 void act(id?'counter':'offer',{trade:getTrade(),...(id?{offerId:id}:{})},from)}});
root.addEventListener('change',e=>{const t=e.target as HTMLInputElement;if(t.id==='trade-to'&&state){const other=state.players[Number(t.value)];document.getElementById('take-choices')!.innerHTML=tradeChoices(state,other.id,'take');document.getElementById('partner-label')!.textContent='SEN ALIYORSUN · '+other.name;document.getElementById('take-label')!.textContent='Nakit (en çok '+other.cash+')';const cash=document.getElementById('takeCash') as HTMLInputElement;cash.max=String(other.cash);cash.value='0'}updateTradeSummary()});
root.addEventListener('input',e=>{
 const input=e.target as HTMLInputElement;
 if(input.id==='chat-text')draftMessage=input.value;
 else updateTradeSummary();
});
setup();
const inviteCode=new URLSearchParams(location.search).get('room');
const previous=previousRoom();
if(previous&&(!inviteCode||previous.code===inviteCode))onlineMenu(previous.code,{...previous});
else if(inviteCode)onlineMenu(inviteCode);
