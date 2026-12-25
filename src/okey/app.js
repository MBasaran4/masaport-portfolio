'use strict';
const root=document.querySelector('#ok-main'),help=document.querySelector('#ok-help');
const colMode=globalThis.MP_TILE_VARIANT==='columns', title=colMode?'Japon Okeyi':'101 Okey';
document.title=title+' · MasaPort';
let game=null,tabTimer=null,feedback='',sort='color',selected=[],draft=[],draftKind='meld',colPractice=false,flash=-1;
const colors=['Siyah','Kırmızı','Mavi','Sarı'],cl=['',' ok-red',' ok-blue',' ok-yellow'];
function tileLabel(t,slot){return t.w?'Okey · '+colors[t.c]+' '+t.n+(slot?' · '+colors[slot.c]+' '+slot.n:''):(t.f?'Sahte okey · ':'')+colors[t.c]+' '+t.n}
function face(t,{click=false,active=false,stage=false,slot=null,newTile=false}={}){
 if(!t)return '<span class="ok-tile ok-back" aria-label="Kapalı taş"></span>';
 const label=tileLabel(t,slot),cn='ok-tile'+(cl[t.c]||'')+(t.w?' ok-joker':'')+(t.f?' ok-fake':'')+(stage?' ok-staged':'')+(newTile?' ok-new':'');
 const labelText=t.w?(slot?'★'+slot.n:'★'):String(t.n);
 return click?'<button type="button" class="'+cn+'" data-tile="'+t.id+'" aria-label="'+label+'" aria-pressed="'+active+'"'+(stage?' disabled':'')+'>'+labelText+'</button>':'<span class="'+cn+'" title="'+label+'" aria-label="'+label+'">'+labelText+'</span>';
}
const btn=(id,t,primary=false,disabled=false)=>'<button type="button" class="ok-btn'+(primary?' ok-primary':'')+'" data-do="'+id+'"'+(disabled?' disabled':'')+'>'+t+'</button>';
const name=i=>netName(i)??(colMode?(colPractice?(i?'Bot '+i:'Sen'):'Oyuncu '+(i+1)):(i?'Bot '+i:'Sen'));
const history=()=>'<aside class="ok-panel"><h2>Masa geçmişi</h2><ul class="ok-history">'+(game.log.length?game.log.slice(0,12).map(e=>'<li>'+e+'</li>').join(''):'<li>İlk hamle bekleniyor.</li>')+'</ul></aside>';
function header(){
 return '<div class="ok-top"><div><p class="ok-kicker">'+(colMode?(okNet.room?'SÜTUN MODU · ONLINE':'SÜTUN MODU · YEREL'):'KATLAMASIZ · TEK EL')+'</p><h1>'+title+'</h1></div><div class="ok-actions">'+btn('help','Kurallar')+(okNet.room?btn('net-leave','Odadan ayrıl'):btn('reset','Yeni masa'))+'</div></div>';
}
function errorBox(){return '<p class="ok-error" role="status">'+escHtml(feedback)+'</p>'}
function outcome(){
 const e=game.end;if(!e)return '';
 const s=e.winner===null?(colMode?'Masa kilitlendi · Berabere':'Stok bitti · El sona erdi'):(name(e.winner)+' kazandı');
 return '<section class="ok-card ok-result" role="status"><h2>'+s+'</h2>'+(e.scores?'<table class="ok-score" aria-label="El sonu puanları">'+e.scores.map((p,i)=>'<tr><td>'+name(i)+'</td><td>'+p+'</td></tr>').join('')+'</table>':'<p class="ok-dim">Toplam '+game.moves+' taş yerleştirildi · '+game.rescues+' stok takası</p>')+(okNet.room?(okNet.room.host===localSeat()?btn('net-rematch','Yeni el için lobiye dön',true):'<p class="ok-dim">Yeni el için oda sahibini bekle.</p>'):btn('reset','Yeni masa',true))+'</section>';
}
function render(focus=null){
 const scroll=Array.from(root.querySelectorAll('.ok-play-sets .ok-table'),el=>[el.scrollLeft,el.scrollTop]);
 root.innerHTML=game?(colMode?renderColumn():render101()):setupMenu();
 root.querySelectorAll('.ok-play-sets .ok-table').forEach((el,i)=>{if(scroll[i])el.scrollTo(...scroll[i])});
 if(rackDrag?.ghost)root.querySelector('.ok-rack-slot [data-tile="'+rackDrag.id+'"]')?.classList.add('ok-drag-source'); if(focus)root.querySelector(focus+':not(:disabled)')?.focus({preventScroll:true});
 if(okNet.room||!game||game.end||tabTimer!==null)return;
 const bot=colMode?colPractice&&game.turn!==0:game.turn!==0;
 if(bot)tabTimer=setTimeout(()=>{
  tabTimer=null;flash=-1;
  if(colMode){const opts=placesColumn(game);if(opts.length)putColumn(game,opts[0]);else passColumn(game)}
  else bot101(game);
  render();
 },colMode?210:395);
}
function helpOpen(){
 document.querySelector('#ok-help-body').innerHTML='<p class="ok-kicker">MASAPORT / TAŞ OYUNLARI</p><h2 id="ok-help-title">'+title+' kuralları</h2>'+(colMode?'<ul><li>Oyuncu başına 6, 4 veya 3 sütun; her sütunda 4 taş vardır.</li><li>Sayısı eşleşen sütuna koy; renk önemli değil. Sayıyı henüz kullanmadıysan kapalı bir sütun açabilirsin.</li><li>Taş üstten girer, alttaki kapalı taş açılır ve zincir sürer.</li><li>Yer yoksa ortaya bırak. Herkes pas geçerse taş stokla değiştirilir. Stokta da oynanabilir taş yoksa el berabere biter.</li><li>Tüm sütunlarını dolduran kazanır. Bu denemede joker yok.</li></ul>':'<ul><li>Başlayan 22 taşla atar. Sonrakiler taş çekip veya son atılanı alıp oynar.</li><li>Aynı renkte ardışık en az üç taş veya farklı renkte aynı sayıdan 3–4 taş bir perdir. İlk açılış 101 puan veya 5 çiftle yapılır. Tüm elini tek seferde açıp son taşı atarak da bitebilirsin.</li><li>Göstergeyi takip eden aynı renkteki taş okeydir. Sahte okey, gösterdiği sayı ve renk olarak oynanır.</li><li>Yandan aldığın taşı o tur kullan ya da geri bırak. Açtıktan sonra uygun masadaki perlere taş işleyebilirsin.</li><li>Bu sürüm tek eldir; eşli, katlamalı, turnuva cezaları ve yerdeki okeyi geri alma yok.</li></ul>')+'<form method="dialog"><button class="ok-btn ok-primary">Anladım</button></form>';
 help.showModal();
}
function stage(kind){
 if(!selected.length)return 'Önce ıstakandan taş seç.';
 if(draft.length&&draftKind!==kind)return 'Perlerle çiftleri bu açılışta karıştırma.';
 const m=meld101(selected.map(id=>game.seats[localSeat()].hand.find(t=>t.id===id)),kind);
 if(!m)return kind==='pairs'?'Çift için aynı renk ve sayıda iki taş seç.':'Bu taşlar geçerli bir per oluşturmuyor.';
 draftKind=kind;draft.push({ids:[...selected],value:m.value,kind});selected=[];return '';
}
document.addEventListener('submit',e=>{
 if(e.target.id!=='ok-start')return;e.preventDefault();const data=new FormData(e.target);
 colPractice=data.get('players')==='bot';game=colMode?makeColumn(Number(data.get('n'))):make101();feedback='';selected=[];draft=[];rackSlots=[];render();
});
root.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b||b.disabled||suppressRackClick)return;
 const {do:id,tile,col,remove,into,variant}=b.dataset;
 if(id?.startsWith('net-')){await onlineClick(id,b);return}
 if(id==='help'){helpOpen();return}
 if(id==='reset'){
  if(!game.end&&!await mpConfirm(b,'Yeni masa açılsın mı?','Bu eldeki ilerleme kaybolacak.','Yeni masa','Oyunda kal'))return;
  clearTimeout(tabTimer);tabTimer=null;game=null;feedback='';selected=[];draft=[];rackSlots=[];flash=-1;render();return;
 }
 if(!game)return;
 feedback='';let focus=null;
 if(tile!==undefined){if(game.turn!==localSeat()||game.phase!=='play'||game.end)return;const k=Number(tile);selected=selected.includes(k)?selected.filter(x=>x!==k):[...selected,k];focus='[data-tile="'+k+'"]'}
 else if(col!==undefined){const k=Number(col);flash=k;if(okNet.room){onlineMove('put',{column:k});return}feedback=putColumn(game,k)||'';if(!feedback)focus='[data-col="'+(placesColumn(game)[0]??k)+'"]'}
 else if(id==='pass'){flash=-1;if(okNet.room){onlineMove('pass');return}feedback=passColumn(game)||'';if(!feedback)focus='[data-col="'+(placesColumn(game)[0]??0)+'"]'}
 else if(id==='sort'){sort=sort==='color'?'number':'color';rackSlots=createRack([...game.seats[localSeat()].hand].sort((a,b)=>(sort==='color'?(a.c-b.c)*14+a.n-b.n:(a.n-b.n)*5+a.c-b.c)||a.id-b.id));}
 else if(id==='clear'){selected=[];draft=[]}
 else if(id==='draw'){if(okNet.room){onlineMove('draw');return}feedback=stock101(game)||''}
 else if(id==='take'){if(okNet.room){onlineMove('take');return}feedback=take101(game)||''}
 else if(id==='return'){if(okNet.room){onlineMove('return');return}feedback=return101(game)||'';if(!feedback){selected=[];draft=[]}}
 else if(id==='stage'||id==='pair')feedback=stage(id==='pair'?'pairs':'meld');
 else if(id==='suggest'){const p=plan101(game);if(!p)feedback='Bu elde otomatik bir açılış bulunamadı. Kendi perlerini seçebilirsin.';else{draftKind=p.kind;draft=p.groups.map(ids=>({ids,kind:p.kind,value:meld101(ids.map(id=>game.seats[localSeat()].hand.find(t=>t.id===id)),p.kind).value}));selected=[]}}
 else if(id==='lay'){if(okNet.room){onlineMove('lay',{groups:draft.map(x=>x.ids),kind:draftKind});return}feedback=lay101(game,draft.map(x=>x.ids),draftKind)||'';if(!feedback){draft=[];selected=[]}}
 else if(id==='discard'){if(okNet.room){onlineMove('discard',{id:selected[0]});return}feedback=discard101(game,selected[0])||'';if(!feedback)selected=[]}
 else if(remove!==undefined)draft.splice(Number(remove),1);
 else if(into!==undefined){if(okNet.room){onlineMove('extend',{index:Number(into),id:selected[0],variant:Number(variant)});return}feedback=extend101(game,Number(into),selected[0],Number(variant))||'';if(!feedback)selected=[]}
 render(focus||(id?'[data-do="'+id+'"]':null));
});
const motion=document.querySelector('#ok-motion');
try{motion.checked=localStorage.getItem('mp-okey-motion')==='1'}catch{}
const applyMotion=()=>{document.body.classList.toggle('ok-no-motion',motion.checked);try{localStorage.setItem('mp-okey-motion',motion.checked?'1':'0')}catch{}};
motion.addEventListener('change',applyMotion);applyMotion();
document.querySelector('#okey-settings-button').onclick=()=>document.querySelector('#ok-settings').showModal();
document.querySelector('#masaPortHome').addEventListener('click',async e=>{
 if(okNet.room){
  e.preventDefault();const home=e.currentTarget;
  if(!game||game.end||await mpConfirm(home,'Odadan ayrıl?','Devam eden masa tüm oyuncular için kapanacak.','Odadan ayrıl','Oyunda kal')){onlineLeave();location.href=home.href}
  return;
 }
 if(!game||game.end)return;e.preventDefault();const a=e.currentTarget;
 if(await mpConfirm(a,'Masadan ayrıl?','Yerel el kaydedilmeyecek.','Masadan ayrıl','Oyunda kal'))location.href=a.href;
});
