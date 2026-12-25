let rackSlots=[],rackDrag=null,suppressRackClick=false;
function renderRack101(hand,play,staged){
 if(!rackSlots.length)rackSlots=createRack(hand);else syncRack(rackSlots,hand);
 const stone=new Map(hand.map(t=>[t.id,t]));
 return '<p id="ok-rack-help" class="ok-dim ok-rack-help">Taşları istediğin göze sürükle. Taş seçmek için tıkla; klavyeyle taşın üzerindeyken Alt + ok tuşlarını kullan.</p><div class="ok-rack-wood" role="group" aria-label="İki sıralı ıstaka" aria-describedby="ok-rack-help"><div class="ok-rack-slots">'+rackSlots.map((id,i)=>'<div class="ok-rack-slot" data-slot="'+i+'">'+(id===null?'':face(stone.get(id),{click:true,active:play&&selected.includes(id),stage:staged.has(id),muted:!play}))+'</div>').join('')+'</div></div><div class="ok-sr" id="ok-rack-live" aria-live="polite"></div>';
}
function rackMove(id,target,recoverFocus){
 if(!shiftRack(rackSlots,id,target))return false;
 render(recoverFocus?'[data-tile="'+id+'"]':null);
 const live=document.querySelector('#ok-rack-live');
 if(live)live.textContent='Taş '+(1+Math.floor(target/RACK_COLS))+'. sırada '+(1+target%RACK_COLS)+'. göze taşındı.';
 return true;
}
function rackHit(x,y){
 return document.elementFromPoint(x,y)?.closest('.ok-rack-slot')??null;
}
function rackOver(target){
 root.querySelector('.ok-drop-here')?.classList.remove('ok-drop-here');
 target?.classList.add('ok-drop-here');
}
function rackFollow(e){
 if(!rackDrag?.ghost)return;
 rackDrag.ghost.style.left=e.clientX+'px';rackDrag.ghost.style.top=e.clientY+'px';
 rackOver(rackHit(e.clientX,e.clientY));
}
function rackFinish(e,drop){
 const d=rackDrag;
 if(!d||d.pointer!==e.pointerId)return;
 rackDrag=null;
 if(!d.ghost)return;
 const target=drop?rackHit(e.clientX,e.clientY):null;
 d.ghost.remove();rackOver(null);
 root.querySelector('.ok-drag-source')?.classList.remove('ok-drag-source');
 suppressRackClick=true;setTimeout(()=>{suppressRackClick=false},0);
 if(target)rackMove(d.id,Number(target.dataset.slot),false);
}
root.addEventListener('pointerdown',e=>{
 if(colMode||!e.isPrimary||e.button!==0||rackDrag)return;
 const tile=e.target.closest('.ok-rack-slot [data-tile]');
 if(!tile||tile.disabled)return;
 rackDrag={pointer:e.pointerId,id:Number(tile.dataset.tile),x:e.clientX,y:e.clientY,ghost:null};
});
window.addEventListener('pointermove',e=>{
 const d=rackDrag;if(!d||d.pointer!==e.pointerId)return; if(e.pointerType==='mouse'&&e.buttons===0){rackFinish(e,false);return}
 if(!d.ghost){
  if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)return;
  const tile=root.querySelector('.ok-rack-slot [data-tile="'+d.id+'"]');
  if(!tile||tile.disabled){rackDrag=null;return}
  const b=tile.getBoundingClientRect(),ghost=tile.cloneNode(true);
  ghost.removeAttribute('data-tile');ghost.setAttribute('aria-hidden','true');ghost.tabIndex=-1;
  ghost.classList.add('ok-drag-ghost');ghost.style.width=b.width+'px';ghost.style.height=b.height+'px';
  document.body.append(ghost);d.ghost=ghost;tile.classList.add('ok-drag-source');
 }
 e.preventDefault();rackFollow(e);
},{passive:false});
window.addEventListener('pointerup',e=>rackFinish(e,true));
window.addEventListener('pointercancel',e=>rackFinish(e,false));
window.addEventListener('blur',()=>{if(rackDrag)rackFinish({pointerId:rackDrag.pointer},false)});
root.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&rackDrag){rackFinish({pointerId:rackDrag.pointer},false);return}
 if(!e.altKey)return;
 const tile=e.target.closest('.ok-rack-slot [data-tile]');
 if(!tile||tile.disabled)return;
 const id=Number(tile.dataset.tile),from=rackSlots.indexOf(id);
 const d={ArrowLeft:-1,ArrowRight:1,ArrowUp:-RACK_COLS,ArrowDown:RACK_COLS}[e.key];
 if(!d)return;
 e.preventDefault();
 if((d===-1&&from%RACK_COLS===0)||(d===1&&from%RACK_COLS===RACK_COLS-1))return;
 rackMove(id,from+d,true);
});
function card101(i,pos){
 const s=game,seat=s.seats[i],opponent=i!==localSeat();
 return '<div class="ok-seat ok-seat-'+pos+(s.turn===i?' ok-seat-turn':'')+'" data-seat="'+i+'"><div class="ok-seat-tag"><strong>'+name(i)+'</strong><span>'+seat.hand.length+' taş · '+(seat.open?(seat.open==='pairs'?'Çift açtı':'Açtı'):'Kapalı')+(s.turn===i?' · Sırada':'')+(okNet.room&&!okNet.room.players[i]?.connected?' · Çevrimdışı':'')+'</span></div>'+(opponent?'<div class="ok-away-rack" aria-hidden="true">'+Array.from({length:22},(_,i)=>'<span class="ok-away-slot">'+(i<seat.hand.length?face(null):'')+'</span>').join('')+'</div>':'')+'</div>';
}
function miniColumns(row){
 return '<div class="ok-mini-board" role="group" aria-label="Diğer oyuncunun sütunları">'+row.map(c=>'<div class="ok-mini-col" aria-label="'+(c.n?'Sayı '+c.n:'Kapalı')+' · '+c.open.length+'/'+game.rows+'">'+c.open.map(t=>face(t)).join('')+c.closed.map(()=>face(null)).join('')+'</div>').join('')+'</div>';
}
function cardCol(i,pos,interactive=''){
 const s=game,row=s.seats[i];
 return '<div class="ok-seat ok-seat-'+pos+(s.turn===i?' ok-seat-turn':'')+'" data-seat="'+i+'"><div class="ok-seat-tag"><strong>'+name(i)+'</strong><span>'+row.filter(c=>!c.closed.length).length+'/'+row.length+' sütun'+(s.turn===i?' · Sırada':'')+(okNet.room&&!okNet.room.players[i]?.connected?' · Çevrimdışı':'')+'</span></div>'+(interactive||miniColumns(row))+'</div>';
}
function corners101(views){
 return Object.entries(views).map(([pos,i])=>{
  const top=game.discards[i].at(-1);
  const take=top&&top.id===game.playable&&i===(game.turn+3)%4&&game.phase==='draw'&&game.turn===localSeat()&&!game.end&&netReady();
  const label=name(i)+' · '+(top?tileLabel(top):'Boş');
  const body=(top?face(top):'<span class="ok-empty-pile"></span>')+'<small>'+(take?'Yandan al':name(i))+'</small>';
  const attrs=' class="ok-corner ok-drop-'+pos+'" data-pile="'+i+'" aria-label="'+(take?'Yandan al · ':'')+label+'"';
  return take?'<button type="button" data-do="take"'+attrs+'>'+body+'</button>':'<div role="group"'+attrs+'>'+body+'</div>';
 }).join('');
}
function aroundTable(n,viewer,center,south,card){
 const views=tablePositions(n,viewer);
 return '<div class="ok-table-frame '+(card===card101?'ok-table-101':'')+'"><div class="ok-table-grid">'+(card===card101?corners101(views):'')+Object.entries(views).map(([pos,i])=>pos==='south'?card(i,pos,south):card(i,pos)).join('')+'<div class="ok-table-center">'+center+'</div></div></div>';
}