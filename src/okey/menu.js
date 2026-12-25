const entryPrefs={count:2,rivals:'local',name:'',code:''};
const entryIcon=key=>{
 const d={local:'M3 4h18v13H3zM8 21h8m-4-4v4',create:'M4 4h16v16H4zM12 8v8m-4-4h8',join:'M13 4h7v16h-7M3 12h12m-4-4 4 4-4 4',users:'M6 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',arrow:'M5 12h14m-5-5 5 5-5 5',rules:'M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1zm0 0v15'}[key];
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
};
function entryArt(){
 const tile=(x,y,k,color='#23433e',back=false,tilt=0)=>'<g transform="translate('+x+' '+y+') rotate('+tilt+' 18 23)"><rect x="1" y="5" width="36" height="45" rx="5" fill="#0d241f" opacity=".65"/><rect width="36" height="45" rx="5" fill="'+(back?'#2b514a':'#c2a680')+'"/><rect width="35" height="42" rx="4" fill="'+(back?'#315b51':'#faebce')+'"/>'+(back?'<path d="m17 10 10 10-10 10L7 20Z" fill="none" stroke="#a6b995" opacity=".7"/>':'<text x="17.5" y="26" font-family="Georgia,serif" text-anchor="middle" font-size="22" font-weight="700" fill="'+color+'">'+k+'</text><circle cx="17.5" cy="34" r="2.1" fill="'+color+'"/>')+'</g>';
 const ink=['#a0382b','#335689','#35463a','#9c6932'];
 const chips=colMode?
  [[-33,0,6],[-33,45,6],[-33,90,6],[10,0,11],[10,45,11],[10,90,0],[53,0,0],[53,45,0],[53,90,0]].map(([x,y,v],i)=>tile(x,y,v,ink[i%4],!v)).join(''):
  [[-47,33,7],[-7,33,8],[33,33,9],[-47,77,11],[-7,77,11],[33,77,11]].map(([x,y,v],i)=>tile(x,y,v,ink[(i<3?0:i-2)%4])).join('');
 return '<svg class="ok-entry-art" viewBox="0 0 420 286" aria-hidden="true"><ellipse cx="211" cy="208" rx="135" ry="38" fill="#07130f" opacity=".30"/><path d="m62 147 148-79 153 78-151 87z" fill="#806143" stroke="#b08c61" stroke-width="4"/><path d="m62 145 148-81 153 81-151 82z" fill="#274b3e" stroke="#d3ae7a" stroke-width="5"/><path d="m78 145 132-70 136 70-134 73z" fill="none" stroke="#87a381" opacity=".55"/><g transform="translate(192 94) rotate(-26) skewY(23) scale(1 .76)">'+chips+'</g>'+tile(93,129,colMode?2:13,ink[1],true,-28)+tile(300,125,9,ink[0],false,26)+'</svg>';
}
function entryHero(){
 return '<aside class="ok-entry-hero '+(colMode?'ok-entry-japon':'ok-entry-101')+'"><div><p class="ok-kicker">MASAPORT / TAŞ OYUNLARI</p><h1>'+title+'</h1><p>'+(colMode?'Taşı yerleştir, alttan çıkanı oyna. Sütunlarını ilk tamamlayan kazanır.':'Perlerini hazırla, masaya aç ve son taşını at.')+'</p></div>'+entryArt()+'<div class="ok-entry-hero-tags"><span>'+entryIcon('users')+(colMode?'2–4 oyuncu':'4 kişilik masa')+'</span><span>'+(colMode?'Sütun modu':'Katlamasız · Tek el')+'</span></div></aside>';
}
function entryTabs(path){
 const busy=!!okNet.ws&&!okNet.room;
 return '<nav class="ok-entry-tabs" aria-label="Masa giriş yolu">'+[['local','Aynı cihaz','net-local'],['create','Oda oluştur','net-create'],['join','Kodla katıl','net-join']].map(([k,label,action])=>{
  const disabled=busy||(!okHttp&&k!=='local');
  return '<button type="button" class="ok-btn" data-ok-entry-path="'+k+'" data-do="'+action+'" aria-pressed="'+String(k===path)+'" '+(disabled?'disabled':'')+'>'+entryIcon(k)+label+'</button>';
 }).join('')+'</nav>';
}
function choiceCards(legend,group,options,selectedValue){
 return '<fieldset class="ok-entry-options ok-entry-options-'+group+'"><legend>'+legend+'</legend><div class="ok-entry-choice-grid">'+options.map(([value,name,desc])=>'<label class="ok-entry-choice"><input name="'+group+'" type="radio" value="'+value+'" '+(String(value)===String(selectedValue)?'checked':'')+'><span><strong>'+name+'</strong><small>'+desc+'</small></span></label>').join('')+'</div></fieldset>';
}
function countOptions(){
 return choiceCards('Oyuncu sayısı','n',[[2,'2 oyuncu','Kişi başı 6 sütun'],[3,'3 oyuncu','Kişi başı 4 sütun'],[4,'4 oyuncu','Kişi başı 3 sütun']],entryPrefs.count);
}
function setupFields(path){
 if(path==='local'){
  if(colMode)return countOptions()+choiceCards('Oyun biçimi','players',[['local','Aynı cihaz','Sırayla aynı ekranda oyna'],['bot','Botlara karşı','Tek başına dene']],entryPrefs.rivals);
  return '<section class="ok-entry-field"><h3>Oyuncular</h3><div class="ok-entry-seats"><span>Sen</span><span>Bot 1</span><span>Bot 2</span><span>Bot 3</span></div><p class="ok-dim">Oda kurmadan tek el oyna.</p></section>';
 }
 return '<fieldset class="ok-entry-options"><legend>'+(path==='join'?'Katılım bilgileri':'Oyuncu bilgileri')+'</legend><label class="ok-entry-input">Masadaki adın<input name="player" autocomplete="nickname" maxlength="24" placeholder="Oyuncu" value="'+escHtml(entryPrefs.name)+'"></label>'+
 (path==='join'?'<label class="ok-entry-input">Oda kodu<input name="code" autocapitalize="characters" autocomplete="off" maxlength="8" placeholder="Ör. 12AB34CD" value="'+escHtml(entryPrefs.code)+'" required></label>':'')+'</fieldset>'+
 (path==='create'?(colMode?countOptions():'<section class="ok-entry-field"><h3>Oyuncular</h3><p><strong>4 gerçek oyuncu</strong></p><p class="ok-dim">Oda kodunu diğer üç oyuncuyla paylaş.</p></section>'):'');
}
function entrySummary(path){
 if(path==='join')return '<div class="ok-entry-meta"><strong>Kodla katıl</strong><p>Oyuncu sayısı ve masa ayarları oda sahibinden gelir.</p></div>';
 if(colMode){
  const n=entryPrefs.count;
  return '<div class="ok-entry-meta"><strong>'+n+' oyuncu · '+12/n+' sütun / kişi</strong><p>Sütun başına 4 taş'+(path==='local'?' · '+(entryPrefs.rivals==='bot'?'Botlara karşı':'Aynı cihaz'):' · Online özel oda')+'</p></div>';
 }
 return '<div class="ok-entry-meta"><strong>'+(path==='local'?'Sen + 3 bot':'4 oyuncu · Online özel oda')+'</strong><p>Katlamasız 101 · Tek el</p></div>';
}
function setupMenu(){
 if(okNet.room)return onlineLobby();
 const path=okNet.panel??'local',join=path==='join',local=path==='local';
 if(okNet.attempt?.code&&!entryPrefs.code)entryPrefs.code=okNet.attempt.code;
 const submitText=join?'Odaya katıl':local?'Masayı başlat':'Özel oda oluştur';
 const busy=!local&&!!okNet.ws&&!okNet.room;
 return '<div class="ok-entry-wrap"><section class="ok-entry">'+entryHero()+'<section class="ok-entry-shell"><header class="ok-entry-heading"><p class="ok-kicker">MASA KURULUMU</p><h2>'+(join?'Bir masaya katıl':local?'Masayı hazırla':'Özel oda kur')+'</h2></header>'+entryTabs(path)+
 '<form id="'+(local?'ok-start':'ok-online-form')+'" class="ok-entry-form"><div class="ok-entry-controls">'+setupFields(path)+'</div><aside class="ok-entry-summary" aria-label="Masa özeti"><p class="ok-kicker">MASA ÖZETİ</p><div id="ok-entry-meta">'+entrySummary(path)+'</div>'+
 (okNet.feedback?'<p class="ok-entry-warning" role="status">'+escHtml(okNet.feedback)+'</p>':'')+
 (!okHttp?'<p class="ok-entry-warning">Online oda için MasaPort’u sunucudan aç.</p>':'')+
 '<button type="submit" class="ok-btn ok-primary ok-entry-cta" '+(busy?'disabled':'')+'>'+(busy?'Bağlanıyor…':submitText)+entryIcon('arrow')+'</button></aside></form></section></section><footer class="ok-entry-footer"><button type="button" class="ok-entry-link" data-do="help">'+entryIcon('rules')+'Nasıl oynanır?</button><a class="ok-entry-link" href="'+(colMode?'./Okey.html':'./Japon-Okeyi.html')+'">'+(colMode?'101 Okey’e geç':'Japon Okeyi’ne geç')+entryIcon('arrow')+'</a></footer></div>';
}
function onlineLobby(){
 const r=okNet.room,p=r.players[r.seat],owner=r.host===r.seat;
 const waiting=r.players.filter(m=>!m).length,ready=r.players.every(m=>m?.connected&&m.ready),connected=okNet.ws?.readyState===WebSocket.OPEN;
 const note=okNet.feedback||(!connected?'Yeniden bağlanıyor…':waiting?waiting+' oyuncu bekleniyor.':!ready?'Herkesin hazır olması bekleniyor.':owner?'Masa hazır. Oyunu başlatabilirsin.':'Masa hazır. Oda sahibini bekle.');
 return '<div class="ok-entry-wrap"><section class="ok-entry">'+entryHero()+'<section class="ok-entry-shell"><header class="ok-entry-heading"><div><p class="ok-kicker">ONLINE / ÖZEL ODA</p><h2>Oyun lobisi</h2></div>'+btn('net-leave','Odadan ayrıl')+'</header><div class="ok-lobby-grid"><section class="ok-entry-field"><h3>Oyuncular</h3><ul class="ok-room-players">'+r.players.map((m,i)=>'<li><strong>'+(m?escHtml(m.name)+(i===r.seat?' · Sen':''):'Boş koltuk')+'</strong><small>'+(m?(i===r.host?'Oda sahibi · ':'')+(m.connected?(m.ready?'Hazır':'Bekliyor'):'Bağlantı kesildi'):'Kodla katılabilir')+'</small></li>').join('')+
 '</ul></section><aside class="ok-entry-summary"><p class="ok-kicker">DAVET KODU</p><div class="ok-room-code"><strong id="ok-room-code">'+r.code+'</strong>'+btn('net-copy','Kodu kopyala')+'<span id="ok-copy-feedback" aria-live="polite"></span></div><p class="ok-dim" role="status">'+escHtml(note)+'</p><div class="ok-entry-lobby-actions">'+btn('net-ready',p?.ready?'Hazır değilim':'Hazırım',!p?.ready,!connected)+
 (owner?btn('net-start','Masayı başlat',!!p?.ready,!ready||!connected):'')+'</div></aside></div></section></section></div>';
}
function rememberEntry(e){
 const t=e.target,form=t.closest('#ok-start,#ok-online-form');
 if(!form)return;
 if(t.name==='player')entryPrefs.name=t.value;
 if(t.name==='code'){entryPrefs.code=t.value.toUpperCase();if(t.value!==entryPrefs.code)t.value=entryPrefs.code;}
 if(t.name==='n'&&t.checked)entryPrefs.count=Number(t.value);
 if(t.name==='players'&&t.checked)entryPrefs.rivals=t.value;
 const box=document.querySelector('#ok-entry-meta');if(box)box.innerHTML=entrySummary(okNet.panel??'local');
}
root.addEventListener('input',rememberEntry);
root.addEventListener('change',rememberEntry);