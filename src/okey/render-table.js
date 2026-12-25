function renderColumn(){
 const s=game,viewer=okNet.room?localSeat():colPractice?0:s.turn,human=viewer===s.turn&&netReady(),available=human?placesColumn(s):[],row=s.seats[viewer];
 const columns=row.map((c,i)=>'<button type="button" data-col="'+i+'" class="ok-col '+(!c.closed.length?'ok-complete':'')+'" '+(!available.includes(i)?'disabled':'')+' aria-label="'+(i+1)+'. sütun · '+(c.n?'Sayı '+c.n:'Kapalı')+' · '+c.open.length+'/'+s.rows+'"><small>'+(!c.closed.length?'Tamam':c.n?'Sayı '+c.n:'Sütun '+(i+1))+'</small>'+c.open.map((t,j)=>face(t,{newTile:i===flash&&j===0})).join('')+c.closed.map(()=>face(null)).join('')+'<small>'+c.open.length+' / '+s.rows+'</small></button>').join('');
 const instruction=s.end?'El sona erdi.':!human?name(s.turn)+' oynuyor…':available.length?(row.some(c=>c.n===s.current.n)?'Aynı sayılı sütunu seç.':'Taşı kapalı sütunlardan birine yerleştir.'):'Bu taş uymuyor. Ortaya bırakıp sırayı geçir.';
 const center='<div class="ok-center-stone">'+face(s.current)+'<div><strong>Ortadaki taş</strong><p class="ok-hint">'+instruction+'</p></div></div><small class="ok-dim">Stok '+s.stock.length+' · '+s.moves+' yerleştirme</small>'+btn('pass','Ortaya bırak',true,!human||available.length>0||!!s.end);
 const south='<div class="ok-columns" style="--cols:'+row.length+'">'+columns+'</div>';
 return header()+onlineStatus()+'<div class="ok-grid"><div>'+outcome()+aroundTable(s.seats.length,viewer,center,south,cardCol)+errorBox()+'</div>'+history()+'</div>';
}
function render101(){
 const s=game,seat=s.seats[localSeat()],active=s.turn===localSeat()&&!s.end&&netReady(),play=active&&s.phase==='play',draw=active&&s.phase==='draw';
 const h=seat.hand,staged=new Set(draft.flatMap(x=>x.ids));
 const groups=s.table.map((m,i)=>{
  const ts=selected.length===1?seat.hand.find(t=>t.id===selected[0]):null,targets=play&&seat.open&&ts?extension101(m,ts):[];
  return '<div class="ok-bundle '+(targets.length?'ok-target':'')+'"><small>'+name(m.seat)+' · '+(m.type==='pair'?'Çift':m.value+' puan')+'</small>'+m.slots.map(a=>face(a.t,{slot:a})).join('')+targets.map((t,j)=>'<button type="button" class="ok-btn" data-into="'+i+'" data-variant="'+j+'">'+(targets.length>1?'İşle · '+colors[t.c]+' '+t.n:'Seçili taşı işle')+'</button>').join('')+'</div>';
 });
 const instruction=s.end?'El sona erdi.':!active?name(s.turn)+' oynuyor…':draw?'Stoktan çek veya son atılan taşı al.':s.side!==null?'Yandan aldığın taşı masada kullan ya da geri bırak.':'Istakandan taş seç: per hazırla, taş işle ya da bir taş at.';
 const points=draft.reduce((n,d)=>n+d.value,0);
 const field=(label,pairs)=>'<section class="ok-play-sets"><h3>'+label+'</h3><div class="ok-table">'+groups.filter((_,i)=>(s.table[i].type==='pair')===pairs).join('')+'</div></section>';
 const center='<div class="ok-play-mat">'+field('Seriler ve gruplar',false)+field('Çiftler',true)+'</div>'+
  '<div class="ok-play-draw"><div class="ok-play-piles">'+
  '<div><span class="ok-stock-pile">'+face(null)+'</span><small>Stok · '+s.stock.length+'</small></div>'+
  '<div>'+face(s.indicator)+'<small>Gösterge</small></div>'+
  '<div>'+face(s.joker)+'<small>Okey</small></div></div>'+
  '<div class="ok-actions">'+btn('draw','Stoktan çek',true,!draw)+(s.side!==null?btn('return','Taşı geri bırak',false,!play):'')+'</div>'+
  '<div class="ok-play-footer">'+instruction+'</div></div>';
 const rack=renderRack101(h,play,staged);
 return header()+onlineStatus()+'<div class="ok-grid"><div>'+outcome()+aroundTable(4,localSeat(),center,'',card101)+'<section class="ok-rack"><div class="ok-toolbar"><h2>Istakan <small class="ok-dim">· '+h.length+'</small></h2><div class="ok-actions">'+btn('sort',sort==='color'?'Sayıya göre diz':'Renge göre diz')+btn('suggest','Açılış öner',false,!play)+'</div></div>'+rack+'<div class="ok-draft">'+draft.map((d,i)=>'<div class="ok-bundle"><small>'+(d.kind==='pairs'?'Çift':d.value+' puan')+'</small>'+d.ids.map(id=>face(h.find(t=>t.id===id))).join('')+'<button type="button" class="ok-btn" data-remove="'+i+'" aria-label="Grubu ıstakaya geri al">Geri al</button></div>').join('')+'</div><div class="ok-actions ok-rack-actions">'+btn('stage','Per ekle',false,!play||selected.length<3)+btn('pair','Çift ekle',false,!play||selected.length!==2)+btn('lay',seat.open?'Masaya koy':draftKind==='pairs'?'Çift aç · '+draft.length:'El aç · '+points,true,!play||!draft.length)+btn('discard','Seçili taşı at',false,!play||selected.length!==1||draft.length>0)+btn('clear','Seçimi temizle',false,!selected.length&&!draft.length)+'</div>'+errorBox()+'</section></div>'+history()+'</div>';
}