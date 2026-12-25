let localFrame,remoteSetup=null,remoteWatchCode=null,remoteWatchSync=null;

let tourTab='overview',tourRight=null,tourWeek=null,tourSquadSeat=null;
const kindLabel=k=>({league:'Lig',cup:'Kupa',groups:'Grup + eleme'}[k]||'Turnuva');
const tourName=(c,i)=>i===null?'Bay':arenaEsc(c.clubs[i]?.name||'—');
function tourScore(f){return f.bye?'BAY':f.score?f.score.join(' : ')+(f.shootout?' (P '+f.shootout.join(':')+')':''):'–'}
function stageName(c,n){if(c.kind==='league')return n+'. Hafta';if(c.kind==='groups')return n<=3?'Grup · '+n+'. hafta':n===4?'Yarı final':'Final';const total=Math.ceil(Math.log2(c.count)),left=total-n;return left===0?'Final':left===1?'Yarı final':'Çeyrek final'}
function formDots(form=[]){return '<span class="tour-form">'+form.map(v=>'<i class="form-'+v+'" title="'+({w:'Galibiyet',d:'Beraberlik',l:'Mağlubiyet'}[v])+'">'+({w:'G',d:'B',l:'M'}[v])+'</i>').join('')+'</span>'}
function fixtureStatus(f){return f.bye?'BAY':f.done?'MS':f.phase==='match'?(f.minute==null?'CANLI':Math.max(1,f.minute)+'′'):f.phase==='tactics'?'Hazırlık':'Planlandı'}
function tourFixture(c,f){
 const own=f.home===c.managerSeat||f.away===c.managerSeat;
 return '<div class="tour-fixture '+(f.done?'done':f.phase==='match'?'live':'')+(own?' own-fixture':'')+'"><span>'+tourName(c,f.home)+'</span><div class="tour-fixture-score"><b>'+tourScore(f)+'</b><small>'+fixtureStatus(f)+'</small></div><span>'+tourName(c,f.away)+(f.winner!==null&&f.winner!==undefined&&(c.kind==='cup'||c.kind==='groups'&&f.round>3)?'<small>Tur: '+tourName(c,f.winner)+'</small>':'')+'</span></div>';
}
function tourTables(c){
 return (c.liveStandings||c.standings).map(g=>'<section class="tour-panel"><h3>'+arenaEsc(g.name)+(c.liveStandings?' · Canlı puan durumu':' · Puan durumu')+'</h3><table class="tour-table"><thead><tr><th>#</th><th>Takım</th><th>O</th><th>G</th><th>B</th><th>M</th><th>A</th><th>Y</th><th>Av</th><th>P</th><th class="tour-form-col">Form</th></tr></thead><tbody>'+g.rows.map((r,i)=>'<tr class="'+(r.seat===c.managerSeat?'own':'')+'"><td>'+(i+1)+'</td><td>'+tourName(c,r.seat)+'</td>'+[r.played,r.w,r.d,r.l,r.gf,r.ga,r.gd,r.points].map((v,j)=>'<td'+(j===7?' class="tour-points"':'')+'>'+v+'</td>').join('')+'<td class="tour-form-col">'+formDots(r.form)+'</td></tr>').join('')+'</tbody></table></section>').join('');
}
function tourRounds(c,all=false){
 const entries=all?c.rounds.map((r,i)=>[r,i+1]).filter(([,n])=>tourWeek===null||n===tourWeek):[[c.rounds[c.round-1]||[],c.round]];
 return entries.map(([r,week])=>'<section class="tour-panel"><h3>'+stageName(c,week)+(week===c.round?'<small class="tour-tag">GÜNCEL</small>':'')+'</h3>'+r.map(f=>tourFixture(c,f)).join('')+'</section>').join('');
}
function tourLeaders(c,keys=['goals','assists','ratings']){
 return [['goals','Gol krallığı','goals'],['assists','Asist krallığı','assists'],['ratings','Ortalama reyting','rating']].filter(row=>keys.includes(row[0])).map(([key,title,field])=>'<section class="tour-panel"><h3>'+title+'</h3><table class="tour-table"><thead><tr><th>#</th><th>Oyuncu</th><th>Takım</th><th>Değer</th></tr></thead><tbody>'+((c.leaderboard[key]||[]).map((p,i)=>'<tr><td>'+(i+1)+'</td><td>'+arenaEsc(p.name)+'</td><td>'+tourName(c,p.seat)+'</td><td>'+p[field]+'</td></tr>').join('')||'<tr><td colspan="4">Henüz veri yok</td></tr>')+'</tbody></table></section>').join('');
}
function tourRules(c){
 const format=c.kind==='league'?(c.legs===2?'Çift devre':'Tek devre')+' · Her galibiyet 3, beraberlik 1 puan. Eşitlik: averaj, atılan gol, başlangıç kurası.':c.kind==='groups'?'İki dörderli grup; grup başına ilk iki takım çapraz yarı finale çıkar. Eleme beraberlikleri penaltılarla sonuçlanır.':'Tek maçlı eleme. Altı takımlı kupada kura ile iki takım ilk turu bay geçer. Beraberlikte doğrudan penaltı atışları.';
 return '<section class="tour-panel"><h3>Turnuva kuralları</h3><p>'+format+'</p><p>Ortak bütçe, 18 oyuncu, tekil futbolcu seçimi. Her turda yeni taktik hazırlığı; oyuncular yeni maça tam kondisyonla çıkar.</p><p>Seçim süresi '+c.seconds+' saniye. Süre dolunca güvenli otomatik seçim yapılır. Bağlantısı 30 saniyeden uzun kesilen yönetici için maç hazırlığı otomatik tamamlanır.</p></section>';
}
function tourBracket(c){
 const start=c.kind==='groups'?4:1,total=c.kind==='groups'?5:Math.ceil(Math.log2(c.count));
 return '<section class="tour-panel"><h3>Eleme ağacı</h3><div class="tour-bracket">'+Array.from({length:total-start+1},(_,i)=>{const week=i+start,r=c.rounds[week-1]||[];return '<div><h4>'+stageName(c,week)+'</h4>'+(r.length?r.map(f=>'<div class="tour-bracket-match"><div class="'+(f.winner===f.home?'win':'')+'">'+tourName(c,f.home)+'<b>'+(f.score?.[0]??'–')+'</b></div><div class="'+(f.away!==null&&f.winner===f.away?'win':'')+'">'+tourName(c,f.away)+'<b>'+(f.score?.[1]??'–')+'</b></div><small>'+fixtureStatus(f)+(f.shootout?' · Penaltılar '+f.shootout.join(':'):'')+'</small></div>').join(''):'<div class="tour-bracket-match unknown">Kura bekleniyor</div>')+'</div>'}).join('')+'</div></section>';
}
function tourSummary(c){
 const seat=c.managerSeat,g=(c.standings||[]).find(g=>g.rows.some(r=>r.seat===seat)),rank=g?g.rows.findIndex(r=>r.seat===seat):-1,row=rank>=0?g.rows[rank]:null;
 const completed=c.rounds.slice(0,c.round).flat().filter(f=>f.done&&!f.bye&&(f.home===seat||f.away===seat)),last=completed.at(-1),next=c.rounds.slice(Math.max(0,c.round-1)).flat().find(f=>!f.done&&(f.home===seat||f.away===seat)),opponent=f=>f.home===seat?f.away:f.home;
 const ownIndex=last?.home===seat?0:1;const result=last?(last.score?[last.score[ownIndex],last.score[1-ownIndex]].join(' : '):'BAY')+(last.shootout?' · P '+[last.shootout[ownIndex],last.shootout[1-ownIndex]].join(':'):''):'Henüz maç yok';
 const lastLabel=last?(last.winner===seat?'Galibiyet':last.winner!==null?'Mağlubiyet':'Beraberlik')+' · '+tourName(c,opponent(last)):'Henüz maç yok';
 const nextText=next?tourName(c,opponent(next)):c.champion!==null?'Turnuva tamamlandı':c.kind==='league'?'Fikstür tamamlandı':last&&last.winner!==null&&last.winner!==seat?'Elendi':'Kura bekleniyor';
 return '<div class="tour-summary"><div><small>TAKIMIN</small><b>'+tourName(c,seat)+'</b><span>'+(row?(rank+1)+'. sıra · '+row.points+' puan':'18 oyunculuk kadro')+'</span></div><div><small>SON MAÇ</small><b>'+result+'</b><span>' +lastLabel+'</span></div><div><small>SIRADAKİ RAKİP</small><b>'+nextText+'</b><span>'+(next?(next.home===seat?'İç saha':'Deplasman'):'Turnuva merkezi')+'</span></div></div>';
}
function tourSquad(c){
 const s=online.state,seat=tourSquadSeat??c.managerSeat,club=s.teams[seat];
 return '<section class="tour-panel"><h3>Turnuva kadroları</h3><nav class="tour-team-nav">'+c.clubs.map((v,i)=>'<button type="button" data-tour-squad="'+i+'" aria-pressed="'+(i===seat)+'">'+tourName(c,i)+'</button>').join('')+'</nav><p class="hint">'+tourName(c,seat)+' · '+(club?.squad?.length||0)+'/18 · Kalan '+localBall.marketMoney(c.clubs[seat].cash)+'</p><table class="tour-table tour-squad-table"><thead><tr><th>#</th><th>Oyuncu</th><th>Mevki</th><th>GEN</th><th>En uygun rol</th><th>Piyasa değeri</th></tr></thead><tbody>'+((club?.squad||[]).map((p,i)=>{const profile=localBall.playerProfile(p),best=profile.roles[0];return '<tr><td>'+(i+1)+'</td><td><button class="tour-player" data-tour-player="'+p.id+'">'+arenaEsc(p.name)+'</button></td><td>'+arenaEsc(localBall.draftPositionLabels[profile.primary])+'</td><td>'+p.rating+'</td><td>'+arenaEsc(best?.label||'–')+' · '+(best?.score||'–')+'</td><td>'+localBall.marketMoney(p.cost)+'</td></tr>'}).join(''))+'</tbody></table></section>';
}
function tourContent(c,tab){
 if(tab==='fixtures')return '<nav class="tour-weeks"><button data-tour-week="all" aria-pressed="'+(tourWeek===null)+'">Tümü</button>'+c.rounds.map((_,i)=>'<button data-tour-week="'+(i+1)+'" aria-pressed="'+(tourWeek===i+1)+'">'+stageName(c,i+1)+'</button>').join('')+'</nav><div class="tour-grid">'+tourRounds(c,true)+'</div>'+(c.kind==='cup'||c.kind==='groups'&&c.round>3?tourBracket(c):'');
 if(tab==='squad')return tourSquad(c);
 if(tab==='stats')return '<div class="tour-grid">'+tourLeaders(c)+'</div>';
 if(tab==='rules')return tourRules(c);
 return tourSummary(c)+'<div class="tour-grid"><div class="tour-stack">'+tourRounds(c)+tourLeaders(c,['goals'])+'</div><div class="tour-stack">'+(tourTables(c)||tourBracket(c))+(c.kind==='groups'&&c.round>3?tourBracket(c):'')+'</div></div>';
}
function bindCompetitionContent(){
 arena.querySelectorAll('[data-tour-week]').forEach(b=>b.onclick=()=>{tourWeek=b.dataset.tourWeek==='all'?null:+b.dataset.tourWeek;showCompetition()});
 arena.querySelectorAll('[data-tour-squad]').forEach(b=>b.onclick=()=>{tourSquadSeat=+b.dataset.tourSquad;showCompetition()});
 arena.querySelectorAll('[data-tour-player]').forEach(b=>b.onclick=()=>{const s=online.state,d={format:'tournament',clubs:s.teams,pool:[],turn:null};const p=s.teams.flatMap(c=>c.squad||[]).find(q=>q.id===+b.dataset.tourPlayer);openPlayerProfile(d,p,b,'')});
}
function showCompetition(){
 const s=online.state,c=s.tournament,manager=s.managerSeat??c.managerSeat,done=c.champion!==null;
 cancelAnimationFrame(localFrame);remoteWatchSync=null;remoteWatchCode=null;
 const canNext=c.roundDone&&!done&&(manager===0||!s.allConnected[0]);
 const action=done?'<button id="tourExit">Arena menüsü</button>':'<button id="nextRound" '+(canNext?'':'disabled')+'>'+(c.roundDone?canNext?(c.kind==='league'&&c.round<c.rounds.length?'Sonraki hafta':c.kind==='league'||c.rounds[c.round-1]?.length===1?'Şampiyonu göster':'Sonraki tur'):'Oda sahibi bekleniyor':'Maçlar tamamlanıyor')+'</button>';
 localScreen('<div class="tour-centre" id="tourCentre"><div class="tour-head"><div><small>'+kindLabel(c.kind)+' · '+c.count+' takım</small><h2>'+arenaEsc(c.name)+'</h2></div><div class="tour-head-actions"><div class="tour-progress"><b>'+(done?'Turnuva tamamlandı':stageName(c,c.round))+'</b><small>'+ (c.roundDone?'Tur tamamlandı':'Maç haftası devam ediyor')+'</small><progress max="'+Math.max(1,c.rounds[c.round-1]?.length||1)+'" value="'+(c.rounds[c.round-1]?.filter(f=>f.done).length||0)+'"></progress></div>'+action+'</div></div>'+(done?'<div class="tour-champion"><small>ŞAMPİYON</small><h2>'+tourName(c,c.champion)+'</h2></div>':'')+'<nav class="tour-tabs">'+[['overview','Genel bakış'],['fixtures','Fikstür'],['squad','Kadrolar'],['stats','İstatistikler'],['rules','Kurallar']].map(([k,l])=>'<button type="button" data-tour-tab="'+k+'" aria-pressed="'+(tourTab===k)+'">'+l+'</button>').join('')+'</nav>'+tourContent(c,tourTab)+'</div>');
 arena.querySelectorAll('[data-tour-tab]').forEach(b=>b.onclick=()=>{tourTab=b.dataset.tourTab;showCompetition()});bindCompetitionContent();
 if(el('nextRound'))el('nextRound').onclick=()=>netAction('nextRound',null);
 if(el('tourExit'))el('tourExit').onclick=()=>reset('intro');
}
function tourBar(){
 const c=online.state?.tournament;if(!c||!['tactics','match'].includes(online.state.phase))return '';
 const scores=(c.rounds[c.round-1]||[]).filter(f=>f.id!==online.state.fixtureId);
 return '<div id="tourBar" class="tour-bar"><b>'+arenaEsc(c.name)+' · Tur '+c.round+'</b>'+scores.map(f=>'<span>'+tourName(c,f.home)+' '+tourScore(f)+' '+tourName(c,f.away)+'</span>').join('')+'<button id="tourPeek" type="button">Turnuva merkezi</button></div>';
}
function bindTourPeek(){
 if(el('tourPeek'))el('tourPeek').onclick=()=>{
  if(el('tourPeekDialog'))return;const c=online.state.tournament;
  arena.insertAdjacentHTML('beforeend','<dialog id="tourPeekDialog" class="tour-dialog"><header><h3>'+arenaEsc(c.name)+'</h3><button id="tourPeekClose">Kapat</button></header><div id="tourPeekContent">'+tourContent(c,'overview')+'</div></dialog>');
  const d=el('tourPeekDialog');el('tourPeekClose').onclick=()=>d.close();d.onclose=()=>d.remove();d.showModal();
 };
}
let lastTourBar='',lastPeek='';
function updateTourBar(){if(el('tourBar')){const next=tourBar();if(next!==lastTourBar){el('tourBar').outerHTML=next;lastTourBar=next;bindTourPeek()}}if(el('tourPeekContent')){const next=tourContent(online.state.tournament,'overview');if(next!==lastPeek){el('tourPeekContent').innerHTML=next;lastPeek=next}}}
function tourClock(){const c=online.state?.tournament;if(el('draftCountdown')&&c)el('draftCountdown').textContent=' · '+(c.secondsLeft??c.seconds)+' sn'+(c.lastAuto?.n===online.state.draft?.n?' · Otomatik seçim yapıldı':'')}

function isTacticalOnline(){return online.active&&online.state?.format==='tactical'}
function tacticalConnected(){return online.synced&&online.state?.persistence!=='error'&&(online.state?.tournament?true:online.state?.connected.every(Boolean))}
function tacticalNotice(){const s=online.state;return '<div class="online-strip" id="tacticalNotice">'+chip('Online · '+s.code)+chip('Sen: '+arenaEsc(s.teams[s.seat].name))+(s.tournament?chip(s.persistence==='durable'?'Kayıtlı turnuva':s.persistence==='error'?'Kayıt bekleniyor':'Geçici turnuva'):'')+(s.persistence==='error'?'<p class="hint">Kayıt bağlantısı bekleniyor; turnuva duraklatıldı.</p>':'')+(s.tournament?.restartedFixtures?.includes(s.fixtureId)?'<p class="hint">Motor sürümü değiştiği için bu maçın hazırlığı yenilendi.</p>':'')+(!online.synced?chip('Yeniden bağlanılıyor'):!s.connected.every(Boolean)?chip('Rakip bekleniyor'):'')+(online.error?'<p class="hint">'+arenaEsc(online.error)+'</p>':'')+'</div>'}
function clearTacticalClient(){remoteSetup=null;remoteWatchCode=null;remoteWatchSync=null;tourTab='overview';tourRight=null;tourWeek=null;tourSquadSeat=null;lastTourBar=lastPeek=''}
let noticeCache='';function updateTacticalNotice(){if(el('tacticalNotice')){const next=tacticalNotice();if(next!==noticeCache){el('tacticalNotice').outerHTML=next;noticeCache=next}}}
function refreshTactical(){const s=online.state;if(!s)return;if(s.phase==='waiting'){phase='onlineWait';render()}else if(s.phase==='draft')draftScreen(s.draft,s.draft.filter||'',-1);else if(s.phase==='tactics'){if(remoteSetup)remoteSetup.paint();else draftScreen(s.draft)}else if(s.phase==='competition')showCompetition();else {updateTacticalNotice();remoteWatchSync?.(performance.now(),true)}}
function acceptTactical(s){
 const before=online.state;
 // Live deltas rely on ordered WebSocket delivery; a resume starts with a complete pool.
 if(s.tournamentSame)s.tournament=before?.tournament;
 if(s.matchDelta){if(!before?.match||before.fixtureId!==s.fixtureId){online.ws?.close();return;}s.match={...before.match,...s.match};}
 if(s.draft?.poolIds&&!s.draft.pool){const cards=new Map([...(before?.draft?.pool||[]),...(before?.draft?.clubs||[]).flatMap(c=>c.squad||[])].map(p=>[p.id,p]));s.draft.pool=s.draft.poolIds.map(id=>cards.get(id));s.draft.clubs=s.draft.clubs.map(c=>c.squadIds?{...c,squad:c.squadIds.map(id=>cards.get(id))}:c);if(s.draft.pool.concat(s.draft.clubs.flatMap(c=>c.squad||[])).some(p=>!p)){online.ws?.close();return;}}
 online.state=s;online.synced=true;rememberTournament(s);
 if(s.phase==='waiting'){phase='onlineWait';render();return}
 if(s.phase==='draft'){const old=before?.draft;if(old){s.draft.query=old.query;s.draft.sort=old.sort;s.draft.filter=old.filter;s.draft.draftUi=old.draftUi}if(s.tournament&&before?.phase==='draft'&&old?.n===s.draft.n&&el('draftSearch')){s.draft=old;tourClock();updateTacticalNotice();return}draftScreen(s.draft,s.draft.filter||'',-1);tourClock();return}
 if(s.phase==='competition'){const old=before?.tournament;const sig=c=>JSON.stringify([c?.round,c?.champion,c?.roundDone,c?.rounds]);if(!el('playerProfile')&&(before?.phase!=='competition'||sig(old)!==sig(s.tournament)||JSON.stringify(before?.allConnected)!==JSON.stringify(s.allConnected)||!el('tourCentre')))showCompetition();else updateTacticalNotice();return;}
 const key=s.code+':'+(s.fixtureId||0);
 if(s.phase==='tactics'){
  if(remoteSetup?.code===key){if(s.ownPlan){remoteSetup.plans[s.seat]=s.ownPlan;remoteSetup.choices[s.seat]=s.ownTactics;}remoteSetup.paint();}
  else draftScreen(s.draft);return;
 }
 if(remoteWatchCode!==key||!el('localPitch')){cancelAnimationFrame(localFrame);remoteWatchCode=key;startPitch(s.teams,null,null,true)}else {updateTacticalNotice();updateTourBar();const old=before?.match,m=s.match,signal=q=>JSON.stringify([q?.paused,q?.rate,q?.goalHold,q?.controls?.home?.coach,q?.controls?.away?.coach,q?.controls?.home?.tactics,q?.controls?.away?.tactics,q?.controls?.home?.sub?.remaining,q?.controls?.away?.sub?.remaining,q?.controls?.home?.sub?.pending,q?.controls?.away?.sub?.pending]);remoteWatchSync?.(performance.now(),signal(old)!==signal(m)||JSON.stringify(before?.connected)!==JSON.stringify(s.connected));}
}
function localScreen(html){
 phase="beta";arena.dataset.screen="beta";
 for(const x of [clubs,listbox,feed,el("auctionHistory"),el("squadDetails"),document.querySelector(".arena-context .sub")])x.hidden=true;
 arena.innerHTML=(isTacticalOnline()?tacticalNotice()+tourBar():'')+html;bindTourPeek();
 const desk=arena.querySelector('.xi');
 if(desk){
  const step=desk.querySelector('.xi-grid')?0:desk.querySelector('.xi-plan,.xi-pair')?1:2;
  (desk.querySelector('.xi-draft-main')||desk).insertAdjacentHTML('afterbegin','<div class="xi-steps">'+['Draft','Taktik','Maç'].map((n,i)=>'<span '+(step===i?'aria-current="step"':'')+'>0'+(i+1)+' · '+n+'</span>').join('')+'</div>');
 }
}
function themedPickers(){
 arena.querySelectorAll('.xi-draft-filters select, .xi-plan select, .xi-watch select').forEach(select=>{
  const trigger=document.createElement('button'),menu=document.createElement('div');
  const id=select.id||select.dataset.setting,title=select.getAttribute('aria-label')||select.parentElement.firstChild.textContent;
  trigger.type='button';trigger.id='pick-'+id;trigger.className='xi-picker';trigger.disabled=select.disabled;
  menu.id='menu-'+id;menu.className='xi-popup';menu.popover='auto';
  menu.setAttribute('role','listbox');menu.setAttribute('aria-label',title);
  select.hidden=true;select.after(trigger);arena.append(menu);
  const items=Array.from(select.options,(op,i)=>{
   const b=document.createElement('button');b.type='button';b.dataset.optionValue=op.value;b.setAttribute('role','option');b.disabled=op.disabled;menu.append(b);
   b.onclick=()=>{menu.hidePopover();select.selectedIndex=i;sync();select.dispatchEvent(new Event('change',{bubbles:true}));(document.getElementById(trigger.id)||trigger).focus({preventScroll:true})};
   return b;
  });
  function sync(){
   const selected=select.selectedOptions[0];if(!selected)return;
   trigger.textContent=selected.text;trigger.setAttribute('aria-label',title+' · '+selected.text);
   items.forEach((b,i)=>{b.textContent=select.options[i].text;b.setAttribute('aria-selected',String(i===select.selectedIndex))});
  }
  sync();select.addEventListener('change',sync);
  trigger.setAttribute('aria-controls',menu.id);trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');
  trigger.onclick=()=>{
   if(menu.matches(':popover-open')){menu.hidePopover();return}
   const r=trigger.getBoundingClientRect();menu.style.width=Math.min(Math.max(190,r.width),innerWidth-16)+'px';
   menu.style.maxHeight=Math.min(360,innerHeight-20)+'px';menu.showPopover({source:trigger});
   menu.style.left=Math.max(8,Math.min(innerWidth-menu.offsetWidth-8,r.left))+'px';
   menu.style.top=Math.max(8,Math.min(innerHeight-menu.offsetHeight-8,r.bottom+menu.offsetHeight<innerHeight?r.bottom+4:r.top-menu.offsetHeight-4))+'px';
   const current=items[select.selectedIndex]||items[0];current?.focus({preventScroll:true});current?.scrollIntoView({block:'nearest'});
  };
  trigger.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();trigger.click()}};
  menu.ontoggle=()=>trigger.setAttribute('aria-expanded',String(menu.matches(':popover-open')));
  menu.onkeydown=e=>{
   if(e.key==='Escape'){e.preventDefault();menu.hidePopover();trigger.focus();return}
   if(e.key==='Tab'){menu.hidePopover();trigger.focus();return}
   const enabled=items.filter(b=>!b.disabled),i=enabled.indexOf(document.activeElement);
   if(!enabled.length)return;
   let next=e.key==='Home'?0:e.key==='End'?enabled.length-1:e.key==='ArrowDown'?(i+1)%enabled.length:e.key==='ArrowUp'?(i-1+enabled.length)%enabled.length:-1;
   if(next<0&&e.key.length===1&&!e.ctrlKey&&!e.metaKey){const ch=e.key.toLocaleLowerCase('tr');next=enabled.findIndex((b,j)=>j>i&&b.textContent.toLocaleLowerCase('tr').startsWith(ch));if(next<0)next=enabled.findIndex(b=>b.textContent.toLocaleLowerCase('tr').startsWith(ch))}
   if(next>=0){e.preventDefault();enabled[next].focus();enabled[next].scrollIntoView({block:'nearest'})}
  };
 });
}
const marketFormat=s=>s.format==='market'||s.format==='tournament';
const draftMoney=(s,value)=>marketFormat(s)?localBall.marketMoney(value):value+' kredi';
function openPlayerProfile(s,p,trigger,filter){
 if(!p||el('playerProfile'))return;
 const remote=isTacticalOnline(),info=localBall.playerProfile(p),positionNames=localBall.draftPositionLabels,legal=(!remote||tacticalConnected()&&s.turn===online.state.seat)&&localBall.legal(s,p),owned=s.clubs.find(c=>c.squad.some(q=>q.id===p.id));
 const short={GK:'KL',LB:'SLB',RB:'SGB',LWB:'SLKB',RWB:'SGKB',CB:'STP',DM:'MDO',CM:'MO',COM:'OOS',LM:'SLO',RM:'SGO',LW:'SLK',RW:'SGK',CF:'OF',ST:'SF'};
 const slots=[['LW',1,1],['ST',2,1],['RW',3,1],['CF',2,2],['LM',1,3],['COM',2,3],['RM',3,3],['CM',2,4],['LWB',1,5],['DM',2,5],['RWB',3,5],['LB',1,6],['CB',2,6],['RB',3,6],['GK',2,7]];
 const tone=(value,max)=>value/max>=.8?'good':value/max>=.6?'mid':'low';
 const profileFit=localBall.draftContextFit(info,s.draftUi?.position||'',s.draftUi?.role&&s.draftUi.role!=='*'?s.draftUi.role:null)||localBall.draftContextFit(info);
 const identity='<div class="xi-profile-identity"><div class="xi-profile-ovr"><strong>'+profileFit.score+'</strong><small>REYTING</small></div><div class="xi-profile-name"><small>FUTBOL EDITION · '+(info.ratingEra==='peak'?'ZİRVE PROFİLİ':info.ratingEra==='current'?'GÜNCEL PROFİL':'OYUNCU PROFİLİ')+'</small><h2 id="playerProfileTitle">'+arenaEsc(info.name)+'</h2><span class="xi-profile-country"><b>'+arenaEsc(info.countryCode||'–')+'</b> '+arenaEsc(info.country)+'</span><span> · '+arenaEsc(positionNames[profileFit.position]+' · '+profileFit.label)+'</span></div></div>';
 const summary='<div class="xi-profile-summary" aria-label="Özet reytingler">'+info.summary.map(row=>'<div class="'+tone(row.value,100)+'"><small>'+arenaEsc(row.label)+'</small><strong>'+row.value+'</strong><i aria-hidden="true"><em style="width:'+row.value+'%"></em></i></div>').join('')+'</div>';
 const pitch='<div class="xi-profile-pitch" aria-label="Oyuncunun ana ve ek mevkileri"><svg viewBox="0 0 220 270" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="#b3d4bc80" stroke-width="1"><rect x="8" y="8" width="204" height="254" rx="2"/><path d="M8 135h204 M55 8v43h110V8 M55 262v-43h110v43 M80 8v18h60V8 M80 262v-18h60v18"/><circle cx="110" cy="135" r="25"/></g></svg>'+slots.map(([key,col,row])=>'<span title="'+arenaEsc(positionNames[key])+'" class="xi-profile-pos '+(info.primary===key?'natural':info.positions.includes(key)?'secondary':'inactive')+'" style="grid-column:'+col+';grid-row:'+row+'">'+short[key]+'</span>').join('')+'</div>';
 const positions='<section class="xi-profile-positions"><h3>Mevkiler</h3>'+pitch+'<div class="xi-profile-chips">'+info.positions.map((position,i)=>'<span title="'+(i?'Alternatif mevki':'Ana mevki')+'" class="'+(i?'secondary':'natural')+'">'+arenaEsc(positionNames[position])+'</span>').join('')+'</div></section>';
 const topRoles='<section class="xi-profile-top-roles"><h3>Öne çıkan roller</h3>'+info.roles.slice(0,4).map(r=>'<div class="xi-profile-best-role"><span><b>'+arenaEsc(r.label)+'</b><small>'+arenaEsc(positionNames[r.position])+'</small></span><i aria-hidden="true"><em style="width:'+r.score+'%"></em></i><strong class="'+tone(r.score,100)+'">'+r.score+'</strong></div>').join('')+'<button type="button" class="xi-profile-more" data-profile-jump="roles">Tüm rolleri gör ›</button></section>';
 const roleRows='<div class="xi-profile-role-grid">'+info.positions.map(position=>'<section class="xi-profile-role-section"><h3>'+arenaEsc(positionNames[position])+' <small>1–99</small></h3>'+info.roles.filter(r=>r.position===position).map(r=>'<div class="xi-profile-role-row"><span>'+arenaEsc(r.label)+'</span><i aria-hidden="true"><em style="width:'+r.score+'%"></em></i><b class="'+tone(r.score,100)+'">'+r.score+'</b></div>').join('')+'</section>').join('')+'</div>';
 const attrSection=g=>'<section class="xi-profile-attr-section" data-attribute-group="'+arenaEsc(g.title)+'"><h3>'+arenaEsc(g.title)+' <small>1–20</small></h3>'+g.rows.map(row=>'<div class="xi-profile-attr" data-attribute="'+row.key+'"><span>'+arenaEsc(row.label)+'</span><i aria-hidden="true"><em style="width:'+row.value*5+'%"></em></i><b class="'+tone(row.value,20)+'">'+row.value+'</b></div>').join('')+'</section>';
 const columns=p.pos==='KL'?['Kalecilik','Mental','Fiziksel','Teknik']:['Teknik','Mental','Fiziksel'];
 const groups='<div class="xi-profile-attrs">'+columns.map(title=>attrSection(info.groups.find(g=>g.title===title))).join('')+'</div>'+(p.pos!=='KL'?'<details class="xi-profile-keeper"><summary>Kalecilik özellikleri</summary>'+attrSection(info.groups.find(g=>g.title==='Kalecilik'))+'</details>':'');
 const birth=info.dob?info.dob.split('-').reverse().join('.'):'—';
 const facts=[['Demo kulüp',info.clubAtRoster||'—'],['Doğum',birth],['Boy',info.heightCm?info.heightCm+' cm':'—'],['Ayak',info.foot], [marketFormat(s)?'Piyasa değeri':'Draft bedeli',draftMoney(s,info.cost)]];
 const details='<div class="xi-profile-facts xi-profile-facts-data">'+facts.map(([label,value])=>'<div><small>'+label+'</small><b title="'+arenaEsc(value==='—'?'Doğrulanmadı':value)+'">'+arenaEsc(value)+'</b></div>').join('')+'</div>';
 const status=owned?'Kadrosunda: '+owned.name:legal?'Seçim sonrası '+draftMoney(s,s.clubs[s.turn].cash-p.cost):'Bu oyuncu şu anda seçilemiyor.';
 const tabs=[['overview','Genel bakış'],['roles','Rol uygunluğu'],['attributes','Özellikler']];
 const source='<details class="xi-profile-source"><summary>Veri ve kaynak bilgisi</summary><p class="xi-profile-note">Portföy sürümü: tüm oyuncular, kulüpler, nitelikler ve fiyatlar kurgusaldır. Gerçek futbolcu verisi içermez.</p></details>';
 arena.insertAdjacentHTML('beforeend','<dialog id="playerProfile" class="xi-profile-dialog xi-profile-modern" aria-labelledby="playerProfileTitle"><header>'+identity+'<button type="button" class="xi-profile-close" aria-label="Profili kapat">×</button></header>'+details+'<nav class="xi-profile-tabs" role="tablist" aria-label="Oyuncu profili bölümleri">'+tabs.map(([key,label],i)=>'<button type="button" id="profile-tab-'+key+'" role="tab" data-profile-tab="'+key+'" aria-controls="profile-panel-'+key+'" aria-selected="'+(i===0)+'">'+label+'</button>').join('')+'</nav><div class="xi-profile-scroll"><section id="profile-panel-overview" role="tabpanel" aria-labelledby="profile-tab-overview" data-profile-panel="overview" class="xi-profile-overview">'+positions+'<div class="xi-profile-overview-right"><section class="xi-profile-ability"><h3>Yetenek özeti <small>1–99</small></h3>'+summary+'</section>'+topRoles+'</div></section><section id="profile-panel-roles" role="tabpanel" aria-labelledby="profile-tab-roles" data-profile-panel="roles" hidden>'+roleRows+'</section><section id="profile-panel-attributes" role="tabpanel" aria-labelledby="profile-tab-attributes" data-profile-panel="attributes" hidden>'+groups+'</section>'+source+'</div><footer><span>'+arenaEsc(status)+'</span><div><button type="button" data-profile-dismiss>Kapat</button><button type="button" data-profile-pick '+(legal?'':'disabled')+'>Kadroya al · '+draftMoney(s,info.cost)+'</button></div></footer></dialog>');
 const dialog=el('playerProfile');
 const showTab=key=>{dialog.querySelectorAll('[data-profile-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.profileTab===key)));dialog.querySelectorAll('[data-profile-panel]').forEach(p=>p.hidden=p.dataset.profilePanel!==key);dialog.querySelector('.xi-profile-scroll').scrollTop=0};
 dialog.querySelectorAll('[data-profile-tab]').forEach(b=>b.onclick=()=>showTab(b.dataset.profileTab));
 dialog.querySelectorAll('[data-profile-jump]').forEach(b=>b.onclick=()=>{showTab(b.dataset.profileJump);dialog.querySelector('[data-profile-tab="'+b.dataset.profileJump+'"]').focus()});
 dialog.querySelector('.xi-profile-close').onclick=dialog.querySelector('[data-profile-dismiss]').onclick=()=>dialog.close();
 dialog.querySelector('[data-profile-pick]').onclick=()=>{
  if(remote){if(legal&&netAction('pick',p.id))dialog.close();return;}
  if(localBall.pick(s,p.id)){s.query='';dialog.close();draftScreen(s,filter,0)}
 };
 dialog.onclose=()=>{dialog.remove();if(trigger.isConnected)trigger.focus({preventScroll:true})};
 dialog.showModal();
}

function tacticTradeoffText(key,value){
 const effect=localBall.tacticTradeoff(key,value);
 return effect?'<span data-tactic-benefit><b>+ Avantaj:</b> '+arenaEsc(effect.advantage)+'</span><span data-tactic-risk><b>− Dezavantaj:</b> '+arenaEsc(effect.disadvantage)+'</span>':'';
}
function tacticTradeoffMarkup(key,value,prefix='xi'){
 return '<small id="'+prefix+'-tradeoff-'+key+'" class="xi-tactic-tradeoff" data-tradeoff="'+key+'" aria-live="polite">'+tacticTradeoffText(key,value)+'</small>';
}
function draftScreen(s,filter='',index=0){
 const remote=isTacticalOnline(),canPick=!remote||tacticalConnected()&&s.turn===online.state.seat;s.filter=filter;
 if(s.turn!==null){
  const multi=s.format==='tournament',ownSeat=multi?online.state.managerSeat:remote?online.state.seat:0;
  const right=multi?(tourRight!==null&&tourRight!==ownSeat?tourRight:s.turn!==ownSeat?s.turn:(ownSeat+1)%s.clubs.length):1-ownSeat;
  const c=s.clubs[s.turn],pos=['KL','SV','OS','FV'],labels=localBall.draftPositionLabels;
  s.sort??='rating';if(['gen','role'].includes(s.sort))s.sort='rating';
  const ui=s.draftUi??={position:'',role:'*',bySeat:{}};ui.sortDirection??=localBall.draftSortDefault(s.sort);
  const prefSeat=remote?ownSeat:s.turn,prefs=ui.bySeat[prefSeat]??={favorites:[],compare:[],only:false};
  const profiles=s.profileCache??=new Map(s.pool.map(p=>[p.id,localBall.playerProfile(p)]));
  const allCards=new Map(s.pool.concat(s.clubs.flatMap(c=>c.squad)).map(p=>[p.id,p]));
  const profile=p=>profiles.get(p.id)||localBall.playerProfile(p);
  // Grid-specific tactical positions without a natural draft card must not appear in the filter.
  const availablePositions=new Set(s.pool.flatMap(p=>profile(p).roles.map(r=>r.position)));
  if(ui.position&&!availablePositions.has(ui.position)){ui.position='';ui.role='*'}
  const fit=p=>localBall.draftContextFit(profile(p),ui.position,ui.role==='*'?null:ui.role);
  const roleLabel=r=>r?labels[r.position]+' · '+r.label:'Uygun rol yok';
  const validRoles=new Map();
  for(const p of s.pool)for(const r of profile(p).roles)if(!ui.position||r.position===ui.position)if(!validRoles.has(r.key))validRoles.set(r.key,r.key?r.label:'Varsayılan rol');
  if(ui.role!=='*'&&!validRoles.has(ui.role))ui.role='*';
  const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ı/g,'i');
  const selectedCards=s.pool.filter(p=>(!filter||p.pos===filter)&&(!prefs.only||prefs.favorites.includes(p.id))&&fit(p));
  const reasonFor=p=>!canPick?'Rakip sırası':localBall.legal(s,p)?'':c.squad.length>=17&&!c.squad.some(q=>q.pos==='KL')&&p.pos!=='KL'?'Kaleci zorunlu':'Bütçe / tamamlanabilir kadro';
  const selectedRows=localBall.sortDraftRows(selectedCards.map(p=>{
   const info=profile(p),best=fit(p),reason=reasonFor(p),compared=prefs.compare.includes(p.id);
   return {player:p,info,best,reason,score:best.score,country:info.countryCode||'-',compared,available:!reason};
  }),s.sort,ui.sortDirection);
  const sortOrder=key=>s.sort===key?(ui.sortDirection==='asc'?'ascending':'descending'):'none';
  const sortHeader=(key,label,title=label)=>'<th scope="col" aria-sort="'+sortOrder(key)+'"><button type="button" class="xi-column-sort" data-draft-sort="'+key+'" data-order="'+sortOrder(key)+'" title="'+arenaEsc(title)+' · sıralamayı değiştir" aria-label="'+arenaEsc(title)+' sıralaması">'+arenaEsc(label)+'</button></th>';
  const autoName=p=>p?.name.split(' ').slice(-1)[0]||'—';
  const rows=[[8,9,10],[5,6,7],[1,2,3,4],[0]],miniLabels={GK:'KL',LB:'SLB',RB:'SGB',CB:'STP',RCB:'STP',LCM:'SLİ',CM:'MO',RCM:'SĞİ',LW:'SLK',ST:'SF',RW:'SGK'};
  const card=(team,i)=>{
   const preview=localBall.draftPreview(team),filled=team.squad.length,remaining=18-filled;
   const active=s.turn===i,spent=marketFormat(s)?s.budget-team.cash:200-team.cash;
   const rowsHtml=rows.map(row=>'<div class="xi-mini-row">'+row.map(n=>{
    const slot=preview.slots[n],p=slot.player;
    return '<span class="xi-mini-slot '+(p?'occupied':'')+'" title="'+arenaEsc((labels[slot.position]||slot.position)+(p?' · '+p.name:''))+'"><small>'+arenaEsc(miniLabels[slot.position]||slot.position)+'</small>'+(p?'<b>'+arenaEsc(autoName(p))+'</b>':'')+'</span>';
   }).join('')+'</div>').join('');
   return '<section class="xi-team xi-draft-team '+(active?'acting':'')+'"><div class="xi-draft-team-title"><h3>'+arenaEsc(team.name)+'</h3><small class="xi-draft-fill" aria-label="'+filled+' / 18 oyuncu">'+filled+'/18</small></div>'+
     '<div class="xi-draft-budget"><small>Kalan bütçe</small><strong>'+draftMoney(s,team.cash)+'</strong><progress max="18" value="'+filled+'" aria-label="Kadro doluluğu"></progress><div class="xi-budget-facts"><span title="Kalan seçim başına bütçe"><small>Ort. / oyuncu</small><b>'+draftMoney(s,remaining?Math.floor(team.cash/remaining):0)+'</b></span><span><small>Harcanan</small><b>'+draftMoney(s,spent)+'</b></span></div></div>'+
     '<div class="xi-draft-pitch-module"><div class="xi-draft-pitch-head"><small>4-3-3 önizleme</small><span class="xi-draft-warning '+(preview.needsKeeper?'required':'')+'" title="'+(preview.needsKeeper?'En az bir kaleci zorunlu.':'Kaleci şartı tamam.')+'">'+(preview.needsKeeper?'KL gerekli':'KL ✓')+'</span></div><div class="xi-mini-field" aria-label="4-3-3 kadro önizlemesi" title="Serbest kadro; '+preview.missing.length+' önizleme yuvası boş">'+rowsHtml+'</div>'+
     '<div class="xi-draft-group-counts">'+pos.map(k=>'<span>'+k+' <b>'+team.squad.filter(p=>p.pos===k).length+'</b></span>').join('')+'</div></div>'+
     '<div class="xi-draft-squad-module"><header><b>Kadro</b></header><div class="xi-draft-team-squad">'+(team.squad.length?team.squad.map(p=>'<div><button class="draft-profile-owned" data-id="'+p.id+'">'+arenaEsc(p.name)+'</button><small>'+p.pos+' · '+draftMoney(s,p.cost)+'</small></div>').join(''):'<small class="xi-squad-empty">Henüz seçim yok</small>')+'</div></div></section>';
  };
  const buttons=selectedRows.map(({player:p,info,best,reason,compared})=>{
   const favorite=prefs.favorites.includes(p.id);
   const lookup=normalize([p.name,info.country,info.clubAtRoster,info.positions.map(k=>labels[k]).join(' '),roleLabel(best)].join(' '));
   return '<tr data-draft-lookup="'+arenaEsc(lookup)+'"><td><div class="xi-draft-player"><button class="xi-draft-fav" data-fav="'+p.id+'" aria-label="'+(favorite?'Favoriden çıkar':'Favoriye ekle')+'" aria-pressed="'+favorite+'">'+(favorite?'★':'☆')+'</button><button class="inspect xi-fit-inspect" data-id="'+p.id+'"><span>'+arenaEsc(p.name)+'</span><small class="xi-best-fit">'+arenaEsc(roleLabel(best))+'</small></button></div></td><td><small>'+arenaEsc(info.countryCode||'—')+'</small></td><td class="xi-draft-rating" data-context-rating="'+best.score+'"><b>'+best.score+'</b></td><td data-market-value="'+p.cost+'">'+draftMoney(s,p.cost)+'</td><td><button class="xi-draft-compare" data-compare="'+p.id+'" aria-pressed="'+compared+'" title="Karşılaştır">'+(compared?'✓':'⇄')+'</button></td><td><button data-pick="'+p.id+'" aria-label="'+arenaEsc(p.name)+' '+(reason||'seç')+'" title="'+arenaEsc(reason||'Kadroya ekle')+'" '+(reason?'disabled':'')+'>'+(reason?(canPick?(reason==='Kaleci zorunlu'?'KL gerekli':'Bütçe'):'Bekle'):'Seç')+'</button></td></tr>';
  }).join('');
  const nav=multi?'<div class="tour-team-nav">'+s.clubs.map((club,i)=>'<button type="button" data-view-team="'+i+'" aria-pressed="'+(i===right)+'" '+(i===ownSeat?'disabled':'')+'>'+arenaEsc(club.name)+' · '+club.squad.length+'/18</button>').join('')+'</div>':'';
  const order=Array.from({length:Math.min(6,s.clubs.length*18-s.n)},(_,i)=>{
   const n=s.n+i,count=s.clubs.length,j=Math.floor(n/count)%2?count-1-n%count:n%count;
   return '<span class="'+(i?'':'current')+'"><small>#'+(n+1)+'</small> '+arenaEsc(s.clubs[j].name)+'</span>';
  }).join('');
  const history=localBall.draftHistory(s),last=history.at(-1);
  const historyMarkup=last?'<details class="xi-draft-history" '+(ui.historyOpen?'open':'')+'><summary><span class="xi-history-kicker">SON SEÇİM · #'+last.pick+'</span><strong data-last-draft-player="'+last.player.id+'">'+arenaEsc(last.player.name)+'</strong><span class="xi-history-team">'+arenaEsc(last.team)+'</span><span class="xi-history-price">'+draftMoney(s,last.player.cost)+'</span><small>Geçmiş ('+history.length+')</small></summary><div class="xi-history-list" aria-label="Draft seçim geçmişi">'+history.slice().reverse().map(entry=>'<div data-history-pick="'+entry.pick+'"><small>#'+entry.pick+'</small><button class="inspect xi-history-profile" data-id="'+entry.player.id+'">'+arenaEsc(entry.player.name)+'</button><span>'+arenaEsc(entry.team)+'</span><b>'+draftMoney(s,entry.player.cost)+'</b></div>').join('')+'</div></details>':'<div class="xi-draft-history xi-history-empty"><span class="xi-history-kicker">SON SEÇİM</span><span>Henüz oyuncu seçilmedi.</span></div>';
  const compareCards=prefs.compare.map(id=>allCards.get(id)).filter(Boolean);
  const comparison=compareCards.length?'<section class="xi-draft-comparison"><div class="xi-draft-comparison-head"><b>Oyuncu karşılaştırma '+compareCards.length+'/2</b><button data-clear-compare>Temizle</button></div><div class="xi-compare-grid">'+compareCards.map(p=>{
   const info=profile(p),r=fit(p)||localBall.draftContextFit(info);
   return '<article><button class="inspect" data-id="'+p.id+'">'+arenaEsc(p.name)+'</button><p><strong>'+r.score+'</strong> '+arenaEsc(roleLabel(r))+' · '+draftMoney(s,p.cost)+'</p><div>'+info.summary.map(a=>'<span>'+arenaEsc(a.label)+' <b>'+a.value+'</b></span>').join('')+'</div></article>';
  }).join('')+'</div></section>':'';

  const positionNames={'':'Tümü',KL:'Kaleci',SV:'Savunma',OS:'Orta saha',FV:'Forvet'};
  const extraSortTitle=s.sort==='value'?'Fiyat/performans':s.sort==='pool'?'Havuz sırası':'Ek sıralama';
  const ratingInfo='Reyting, '+(ui.position?arenaEsc(labels[ui.position])+' mevkindeki':'oyuncunun en uygun')+' rol performansını gösterir. Diğer roller profilde.';
  const filterModule='<div class="xi-draft-tools"><div class="xi-draft-filter-top"><nav aria-label="Mevki grubu">'+['',...pos].map(k=>'<button type="button" data-pos="'+k+'" aria-pressed="'+(filter===k)+'">'+positionNames[k]+'</button>').join('')+'</nav><button type="button" id="draftFavorites" aria-pressed="'+prefs.only+'">★ Favoriler <b>'+prefs.favorites.length+'</b></button></div>'+
   '<div class="xi-draft-filters"><label class="xi-draft-search"><span class="xi-sr-only">Oyuncu, ülke veya kulüp</span><input id="draftSearch" type="search" value="'+arenaEsc(s.query||'')+'" placeholder="Oyuncu, kulüp veya ülke ara"></label><label><span class="xi-sr-only">Mevki</span><select id="draftExactPos" aria-label="Mevki"><option value="">Tüm mevkiler</option>'+Object.entries(labels).filter(([k])=>availablePositions.has(k)).map(([k,v])=>'<option value="'+k+'" '+(ui.position===k?'selected':'')+'>'+arenaEsc(v)+'</option>').join('')+'</select></label><label><span class="xi-sr-only">Rol</span><select id="draftExactRole" aria-label="Rol"><option value="*">En uygun rol</option>'+[...validRoles].map(([k,v])=>'<option value="'+arenaEsc(k)+'" '+(ui.role===k?'selected':'')+'>'+arenaEsc(v)+'</option>').join('')+'</select></label></div>'+
   '<div class="xi-draft-listbar"><small id="draftResultCount" aria-live="polite"></small><div class="xi-draft-utilities"><details class="xi-rating-help"><summary>Reyting <span aria-hidden="true">ⓘ</span></summary><p id="playerInfo">'+ratingInfo+'</p></details><details class="xi-draft-sort"><summary>'+extraSortTitle+' <span aria-hidden="true">⌄</span></summary><div class="xi-draft-sort-menu" aria-label="Ek sıralama">'+[['value','Fiyat/performans'],['pool','Havuz sırası']].map(([key,label])=>'<button type="button" data-draft-sort="'+key+'" data-order="'+sortOrder(key)+'" aria-pressed="'+(s.sort===key)+'">'+label+'</button>').join('')+'</div></details></div></div></div>';
  const headerModule='<header class="xi-draft-header"><div class="xi-draft-headline"><div class="xi-draft-turn"><div class="xi-turn-identity" role="status"><small>Seçim sırası</small><strong>'+arenaEsc(c.name)+'</strong></div><span class="xi-turn-counter" title="Seçim sırası">'+(s.n+1)+' / '+(s.clubs.length*18)+'</span>'+(multi?'<span class="tour-clock" id="draftCountdown"></span>':'')+'<details class="xi-order-module"><summary>Sıra planı <span aria-hidden="true">⌄</span></summary><div class="xi-draft-order" aria-label="Sıradaki seçimler">'+order+'<small class="xi-draft-rule-note">18 oyuncu · En az 1 kaleci · Diğer mevkiler serbest</small></div></details></div>'+historyMarkup+'</div></header>';
  localScreen('<div class="xi xi-draft"><div class="xi-grid">'+card(s.clubs[ownSeat],ownSeat)+
    '<section class="xi-draft-main">'+headerModule+nav+
    '<section class="xi-center">'+filterModule+comparison+'<div class="xi-list"><table><thead><tr>'+[['name','Oyuncu / Rol'],['country','Ülke'],['rating','Reyting'],['market','Fiyat'],['compare','⇄','Karşılaştırma'],['select','Seçim','Seçilebilirlik']].map(([key,label,title])=>sortHeader(key,label,title)).join('')+'</tr></thead><tbody>'+(buttons||'<tr><td colspan="6">Uygun oyuncu yok.</td></tr>')+'</tbody></table></div></section></section>'+card(s.clubs[right],right)+'</div></div>');
  if(multi){tourClock();arena.querySelectorAll('[data-view-team]').forEach(b=>b.onclick=()=>{tourRight=+b.dataset.viewTeam;draftScreen(s,filter,-1)})}
  arena.querySelectorAll('.inspect,.draft-profile-owned').forEach(b=>b.onclick=()=>{
   const p=allCards.get(+b.dataset.id);
   arena.querySelector('.viewing')?.classList.remove('viewing');b.closest('tr')?.classList.add('viewing');
   openPlayerProfile(s,p,b,filter);
  });
  const historyPanel=arena.querySelector('details.xi-draft-history');
  if(historyPanel)historyPanel.ontoggle=()=>{ui.historyOpen=historyPanel.open};
  const applySearch=()=>{
   s.query=el('draftSearch').value;const query=normalize(s.query.trim());let visible=0;
   arena.querySelectorAll('[data-draft-lookup]').forEach(row=>{row.hidden=!!query&&!row.dataset.draftLookup.includes(query);if(!row.hidden)visible++});
   el('draftResultCount').textContent=visible===s.pool.length?visible+' oyuncu':visible+' / '+s.pool.length+' oyuncu';
  };
  const redraw=()=>draftScreen(s,filter,-1);
  el('draftSearch').oninput=applySearch;applySearch();
  el('draftExactPos').onchange=e=>{ui.position=e.target.value;ui.role='*';draftScreen(s,'',-1)};
  el('draftExactRole').onchange=e=>{ui.role=e.target.value;redraw()};
  el('draftFavorites').onclick=()=>{prefs.only=!prefs.only;redraw()};
  arena.querySelectorAll('[data-fav]').forEach(b=>b.onclick=()=>{
   const id=+b.dataset.fav,wasFavorite=prefs.favorites.includes(id);
   prefs.favorites=wasFavorite?prefs.favorites.filter(x=>x!==id):[...prefs.favorites,id];
   el('draftFavorites').querySelector('b').textContent=prefs.favorites.length;
   if(prefs.only&&wasFavorite){
    const row=b.closest('tr'),body=row.parentElement,list=row.closest('.xi-list'),scroll=list.scrollTop;
    const visible=Array.from(body.querySelectorAll('tr[data-draft-lookup]:not([hidden])')),i=visible.indexOf(row);
    const next=visible[i+1]||visible[i-1];
    row.remove();
    if(!body.querySelector('[data-draft-lookup]'))body.innerHTML='<tr><td colspan="6">Uygun oyuncu yok.</td></tr>';
    applySearch();list.scrollTop=scroll;
    (next?.querySelector('[data-fav]')||el('draftFavorites')).focus({preventScroll:true});
   }else{
    b.setAttribute('aria-pressed',String(!wasFavorite));
    b.setAttribute('aria-label',wasFavorite?'Favoriye ekle':'Favoriden çıkar');
    b.textContent=wasFavorite?'☆':'★';
   }
  });
  arena.querySelectorAll('[data-compare]').forEach(b=>b.onclick=()=>{const id=+b.dataset.compare;prefs.compare=prefs.compare.includes(id)?prefs.compare.filter(x=>x!==id):[...prefs.compare.slice(-1),id];redraw()});
  arena.querySelector('[data-clear-compare]')?.addEventListener('click',()=>{prefs.compare=[];redraw()});
  arena.querySelectorAll('[data-draft-sort]').forEach(button=>button.onclick=()=>{
   const key=button.dataset.draftSort,header=button.classList.contains('xi-column-sort'),next=localBall.nextDraftSort({key:s.sort,direction:ui.sortDirection},key);
   s.sort=next.key;ui.sortDirection=next.direction;redraw();
   (header?arena.querySelector('.xi-column-sort[data-draft-sort="'+key+'"]'):arena.querySelector('.xi-draft-sort summary'))?.focus({preventScroll:true});
  });
  arena.querySelectorAll('[data-pos]').forEach(b=>b.onclick=()=>{ui.position='';ui.role='*';draftScreen(s,b.dataset.pos,-1)});
  themedPickers();
  const picks=[...arena.querySelectorAll('[data-pick]:enabled')];
  picks.forEach((b,j)=>b.onclick=()=>{if(remote){netAction('pick',+b.dataset.pick);return}if(localBall.pick(s,+b.dataset.pick)){s.query='';draftScreen(s,filter,j)}});
  if(index>=0){const visible=picks.filter(p=>!p.closest('tr')?.hidden);(visible[Math.min(index,visible.length-1)]||el('draftSearch'))?.focus({preventScroll:true})}
  return;
 }
 const plans=s.clubs.map(localBall.plan433),choices=plans.map(()=>({...localBall.defaultMatchTactics}));
 if(remote&&(online.state.ownPlan||online.state.savedPlan)){plans[online.state.seat]=online.state.ownPlan||online.state.savedPlan;choices[online.state.seat]=online.state.ownTactics||online.state.savedTactics;}
 const groups=localBall.matchTacticGroups.map(g=>[g.title,...g.fields.map(f=>[f.key,f.label,f.options.map(op=>op[0]),f.options.map(op=>op[1])])]);
 const chosenRole=(plan,i)=>{
  const options=localBall.roleOptions(plan,i),player=plan.slots[i];
  return options.find(r=>r.key===(plan.jobs[player?.id]||''))||options[0];
 };
 let active=remote?online.state.seat:0,selected=null,drag=null,tab=0,started=false;
 function paint(msg='',focus=''){
  const plan=plans[active],locked=plan.ready||remote&&!tacticalConnected(),disabled=locked?'disabled':'';
  const shape=localBall.formations[plan.shape];
  const short={GK:'KL',LB:'Sol bek',RB:'Sağ bek',LWB:'Sol bek',RWB:'Sağ bek',CB:'Stoper',LCB:'Stoper',RCB:'Stoper',LCM:'Sol iç',CM:'Merkez',RCM:'Sağ iç',DM:'Ön libero',LDM:'Ön libero',RDM:'Ön libero',COM:'10 numara',LW:'Sol kanat',RW:'Sağ kanat',LM:'Sol açık',RM:'Sağ açık',ST:'Santrfor',CF:'Forvet'};
  const jersey=n=>'<span class="xi-jersey" aria-hidden="true"><svg viewBox="0 0 64 56"><path class="shirt-shadow" d="M20 6 25 2 32 8 39 2 44 6 62 18 53 32 46 28 46 54 18 54 18 28 11 32 2 18Z"/><path class="shirt-body" d="M20 4 25 1Q32 10 39 1L44 4 61 16 52 29 45 25 45 52 19 52 19 25 12 29 3 16Z"/><path class="shirt-seams" d="M25 1Q32 12 39 1M19 25L20 4M45 25L44 4M5 18l8 10M59 18l-8 10M20 46h24"/><text x="32" y="34" text-anchor="middle">'+n+'</text></svg></span>';
  function slot(i,onPitch=false){
   const p=plan.slots[i],position=localBall.slotPosition(plan,i),role=chosenRole(plan,i)?.label||'';
   const label=onPitch?((position==='GK'?'Kaleci':short[position]||position)+' · '+role):'Yedek · '+({KL:'Kaleci',SV:'Savunma',OS:'Orta saha',FV:'Hücum'}[p.pos]||p.pos);
   return '<button title="'+arenaEsc(p.name+' · '+(onPitch?(short[position]||position)+' · '+role:label))+'" class="slot '+(p.pos==='KL'?'keeper':'')+'" data-slot="'+i+'" draggable="'+!locked+'" aria-pressed="'+(selected===i)+'" '+disabled+'>'+jersey(plan.numbers[p.id])+'<b>'+arenaEsc(p.name)+'</b><small>'+arenaEsc(label)+'</small></button>';
  }
  const field=Array.from({length:localBall.gridRows*localBall.gridColumns},(_,cell)=>{
   const i=plan.cells.indexOf(cell);
   return i>=0?slot(i,true):'<button type="button" tabindex="-1" class="xi-grid-empty" data-cell="'+cell+'" '+disabled+
    ' aria-label="Boş saha hücresi '+(Math.floor(cell/localBall.gridColumns)+1)+', '+(cell%localBall.gridColumns+1)+'"><span aria-hidden="true">+</span></button>';
  }).join('');
  const lines='<svg class="xi-pitch-lines" viewBox="0 0 700 900" preserveAspectRatio="none" aria-hidden="true"><defs><pattern id="xiNet" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 0h10v10" fill="none" stroke="#cce5d6" stroke-opacity=".22" stroke-width="1"/></pattern></defs><g fill="none" stroke="currentColor" stroke-width="1.7" vector-effect="non-scaling-stroke"><rect x="18" y="21" width="664" height="858" rx="2"/><path d="M18 450H682 M172 21v138h356V21 M268 21v50h164V21 M172 879V741h356v138 M268 879v-50h164v50"/><ellipse cx="350" cy="450" rx="88" ry="74"/><path d="M279 159Q350 225 421 159 M279 741Q350 675 421 741 M18 36Q33 36 33 21 M667 21Q667 36 682 36 M18 864Q33 864 33 879 M667 879Q667 864 682 864"/><path d="M292 21V5h116v16M292 879v16h116v-16" fill="url(#xiNet)"/></g><g fill="currentColor"><circle cx="350" cy="450" r="3.3"/><circle cx="350" cy="115" r="3"/><circle cx="350" cy="785" r="3"/></g></svg>';
  const shapeChoice='<label>Diziliş <select id="formation" '+disabled+'>'+Object.keys(localBall.formations).map(n=>'<option '+(n===plan.shape?'selected':'')+'>'+n+'</option>').join('')+'</select></label>';
  const options=localBall.roleOptions(plan,selected),player=plan.slots[selected],job=chosenRole(plan,selected);
  const editor=!player?'<p class="xi-editor-empty">Oyuncuya tıklayarak rolünü incele.</p>':!job?'<p class="xi-editor-empty">Yedek oyuncu · Sahaya sürükleyebilirsin.</p>':
   '<label><span>'+arenaEsc(player.name)+'</span><select id="xiRole" aria-label="Oyuncu rolü">'+options.map(r=>'<option value="'+r.key+'" '+(r.key===job.key?'selected':'')+'>'+arenaEsc(r.label)+' · '+localBall.roleSuitability(player,localBall.slotPosition(plan,selected),r.key)+'</option>').join('')+'</select></label><small>'+arenaEsc(job.hint)+'</small>';
  const settings=groups[tab].slice(1).map(([key,label,values,names])=>{
   const current=key==='counter'?plan.counter:choices[active][key];
   return '<div class="xi-tactic-setting-card"><label>'+label+'<select data-setting="'+key+'" aria-describedby="xi-tradeoff-'+key+'" '+disabled+'>'+values.map((v,i)=>'<option value="'+v+'" '+(v===current?'selected':'')+'>'+names[i]+'</option>').join('')+'</select></label>'+tacticTradeoffMarkup(key,current)+'</div>';
  }).join('');
  localScreen('<div class="xi xi-tactics-desk"><div class="xi-tabs xi-tactics-team-tabs">'+s.clubs.map((c,i)=>'<button data-team="'+i+'" aria-pressed="'+(i===active)+'" '+(remote&&i!==active?'disabled':'')+'><strong>'+arenaEsc(c.name)+'</strong><small>'+((remote?online.state.ready[i]:plans[i].ready)?'✓ Hazır':'Hazırlanıyor')+'</small></button>').join('')+'</div>'+
   '<div class="xi-plan xi-plan-modern '+(active?"away":"")+'"><section class="xi-lineup-module"><header class="xi-lineup-head"><div><small>İlk 11</small><h3>'+arenaEsc(s.clubs[active].name)+'</h3></div><span class="xi-lineup-help" title="Sahada mevki değiştirmek için sürükle-bırak">Sürükle-bırak'+(plan.custom?' · Serbest':'')+'</span>'+shapeChoice+'</header><div class="xi-pitch-stage"><div class="xi-field xi-tactics-grid '+(selected!==null?'is-arranging':'')+'">'+lines+field+'</div></div><section class="xi-bench-module"><header><h4>Yedekler</h4><small>7 oyuncu</small></header><div class="bench">'+[11,12,13,14,15,16,17].map(i=>slot(i)).join('')+'</div></section></section>'+
   '<aside class="xi-tactics-sidebar"><section class="xi-role-module"><h3>Oyuncu rolü</h3><div class="xi-editor">'+(locked?'Takım hazır · Plan kilitli':editor)+'</div><div id="xiStatus" role="status">'+msg+'</div></section><section class="xi-tactical-module"><h3>Takım talimatları</h3><div class="xi-groups">'+groups.map(([name],i)=>'<button data-group="'+i+'" aria-pressed="'+(tab===i)+'">'+name+'</button>').join('')+'</div><div class="xi-settings">'+settings+'</div></section><div class="xi-ready-module"><button id="localReady'+active+'" '+disabled+'>'+(locked?'Hazır ✓':'Hazırım')+'</button></div></aside></div></div>');
  const gridMove=(i,cell)=>{
   if(i===null||locked)return;
   if(!localBall.moveGrid(plan,i,cell)){el('xiStatus').textContent='Bu taşıma yapılamıyor. Kaleci kendi kale hattında kalmalı.';return}
   selected=i;paint('Konum ve rol seçenekleri güncellendi.','[data-slot="'+i+'"]');
  };
  const move=(i,j)=>{
   if(i<11&&j<11)return gridMove(i,plan.cells[j]);
   if(locked)return;
   if(!localBall.swap433(plan,i,j)){
    selected=i;paint(plan.flexible?'Kaleci yuvasında kaleci bulunmalı.':'Yedekle değişim için aynı mevkiden bir oyuncu seç.', '[data-slot="'+i+'"]');return;
   }
   selected=null;paint('Oyuncular yer değiştirdi.', '[data-slot="'+j+'"]');
  };
  arena.querySelectorAll('[data-slot]').forEach(b=>{
   const i=+b.dataset.slot;
   b.onclick=()=>{
    selected=selected===i?null:i;paint('','[data-slot="'+i+'"]');
   };
   b.ondragstart=e=>{if(locked)return e.preventDefault();drag={active,i};e.dataTransfer.setData('text/plain',String(i));e.dataTransfer.effectAllowed='move';arena.querySelector('.xi-tactics-grid')?.classList.add('is-arranging')};
   b.ondragover=e=>{if(drag?.active===active&&!locked)e.preventDefault()};
   b.ondrop=e=>{e.preventDefault();if(drag?.active===active)move(drag.i,i);drag=null};
   b.ondragend=()=>{drag=null;if(selected===null)arena.querySelector('.xi-tactics-grid')?.classList.remove('is-arranging')};
  });
  if(el('xiRole'))el('xiRole').onchange=function(){
   localBall.setJob(plan,selected,this.value);
   paint('Rol kaydedildi.','#pick-xiRole');
  };
  arena.querySelectorAll('[data-team]').forEach(b=>b.onclick=()=>{if(remote)return;active=+b.dataset.team;selected=drag=null;paint('','[data-team="'+active+'"]')});
  arena.querySelectorAll('[data-group]').forEach(b=>b.onclick=()=>{tab=+b.dataset.group;paint('','[data-group="'+tab+'"]')});
  arena.querySelectorAll('[data-setting]').forEach(b=>b.onchange=()=>{
   if(locked)return;
   const k=b.dataset.setting;
   const field=localBall.matchTacticGroups.flatMap(g=>g.fields).find(f=>f.key===k),value=field.options.find(op=>String(op[0])===b.value)?.[0];
   if(value===undefined)return;
   if(k==='counter')plan.counter=value;
   else choices[active][k]=value;
   el('xi-tradeoff-'+k).innerHTML=tacticTradeoffText(k,value);
  });
  el('localReady'+active).onclick=()=>{
   if(plan.ready||started||locked)return;
   if(remote){netAction('ready11',{shape:plan.shape,slots:plan.slots.map(p=>p.id),cells:plan.cells,jobs:plan.jobs,tactics:{...choices[active],counter:plan.counter}});return}
   plan.ready=true;selected=drag=null;
   if(plans.every(p=>p.ready)){started=true;startPitch(s.clubs,choices,plans);return}
   active=1-active;tab=0;paint('','[data-team="'+active+'"]');
  };
  function changeShape(name){
   if(!localBall.reshape(plan,name))return;
   selected=drag=null;paint('Diziliş güncellendi · '+name,'#pick-formation');
  }
  el('formation').onchange=function(){changeShape(this.value)};
  arena.querySelectorAll('[data-cell]').forEach(b=>{
   const cell=+b.dataset.cell;
   b.ondragover=e=>{if(!locked&&drag?.active===active&&drag.i<11){e.preventDefault();b.classList.add('can-drop')}};
   b.ondragleave=()=>b.classList.remove('can-drop');
   b.ondrop=e=>{e.preventDefault();if(drag?.active===active)gridMove(drag.i,cell);drag=null;b.classList.remove('can-drop')};
  });
  themedPickers();
  if(focus)arena.querySelector(focus)?.focus({preventScroll:true});
 }
 if(remote)remoteSetup={code:online.state.code+':'+(online.state.fixtureId||0),plans,choices,paint};
 paint('','[data-team="'+active+'"]');
}
function startPitch(teams,tactics,plans,remote=false){
 const snapshot=()=>online.state?.match;
 const own=side=>!remote||tacticalConnected()&&side===(online.state.seat?'away':'home');
 const host=()=>!remote||tacticalConnected()&&online.state.seat===0;
 const game=remote?{rules:snapshot().rules,frame:snapshot().frame}:localBall.play(teams,tactics||teams.map(c=>localBall.quickCoachTactics(COACH[c.coach].key)),plans);
 const r=game.rules;
 const quick=r.players===5;
 const coachName=i=>teams[i].coachName||(!remote?COACH[teams[i].coach]?.name:null)||'';
 const playback=remote?{rate:()=>snapshot().effectiveRate,coachStatus:side=>snapshot().controls[side].coach,tacticStatus:side=>snapshot().controls[side].tactics,subStatus:side=>snapshot().controls[side].sub,subOptions:(side,n)=>own(side)?snapshot().controls[side].options[n]||[]:[],changeTactics:(side,patch)=>own(side)&&netAction('tactics11',patch),shout:(side,key)=>own(side)&&netAction('shout11',key),substitute:(side,out,inside)=>own(side)&&netAction('sub11',{out,in:inside})}:localBall.watchPlayback(game,r);
 const goalPanel='<div class="xi-pitch-frame"><canvas id="localPitch" width="840" height="544" aria-label="Canlı maç sahası"></canvas><div id="goalBanner" class="xi-goal-banner" role="status" aria-live="polite" hidden><span class="xi-goal-kicker"></span><strong class="xi-goal-scorer"></strong><span class="xi-goal-assist"></span><b class="xi-goal-score"></b></div></div><div id="lastGoal" class="xi-last-goal" hidden></div>';
 {
  localScreen('<div class="xi"><div class="xi-watch xi-match-board xi-match-modern'+(quick?' xi-quick':'')+'"><div class="xi-watch-toolbar"><div class="xi-watch-controls"><button id="localPause">Duraklat</button><select aria-label="İzleme hızı" id="localRate"><option value="auto" selected>Akıllı hız</option>'+[1,4,12,30,60].map(v=>'<option value="'+v+'">'+v+'×</option>').join('')+'</select><span id="localClock"></span><button id="localSkip">Sonuca geç</button></div><small class="xi-watch-hint" id="watchHint">Önemli pozisyonlar 4 saniye önceden 1,25×.</small></div><div id="matchRosters" class="xi-rosters" aria-label="Maç kadroları"></div><section class="xi-watch-center" aria-label="Maç merkezi"><header>'+(quick?'<small class="xi-quick-label">5v5 · HIZLI MAÇ · 1-2-1</small>':'')+'<h2 id="localScore"><span class="xi-score-home"></span><strong class="xi-score-number"></strong><span class="xi-score-away"></span></h2></header><div id="quickOutcome" class="xi-quick-outcome" hidden></div><div class="xi-pitch-wrap">'+goalPanel+'</div><div id="matchTotals" class="xi-match-stats"></div><section class="xi-match-panel"><div class="xi-log-heading"><h3>Maç anlatımı</h3><button id="xiLive" hidden>Canlıya dön</button></div><div id="localLog" tabindex="0" aria-label="Maç geçmişi"></div></section><div id="matchChanges" class="xi-changes" hidden></div></section></div></div>');
  if(remote){el('localRate').value=snapshot().rate;el('localPause').disabled=!host();el('localRate').disabled=!host();el('localSkip').hidden=true;}
  themedPickers();el('localPause').focus();
 }
 const ctx=el('localPitch').getContext('2d'),log=el('localLog');
 const x=p=>20+p.x*800/r.length,y=p=>20+p.y*504/r.width;
 const dot=(a,b,size,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.arc(a,b,size,0,Math.PI*2);ctx.fill()};
 let prev=game.frame,now=prev,carry=0,lastTime=performance.now(),stop=false,skip=false;
 const clock=()=>Math.floor(now.time/60)+':'+String(Math.floor(now.time%60)).padStart(2,'0');
 const stats=remote?{view:()=>snapshot().stats}:localBall.createWatchStats();
 const goalTracker=remote?null:localBall.createGoalTracker(),quickGoals=[];
 const ledger=remote?{view:()=>snapshot().ledger}:localBall.createMatchLedger(quick?null:plans||teams.map(localBall.plan433),game.frame,quick?teams:null);
 let goalTimer,goalHoldUntil=0;
 let lastStatsTime=-1000;
 const watchSpeed=()=>playback.rate(el('localRate').value);
 function renderStats(){
  const {home,away}=stats.view();
  const rows=[['possession','Topa sahip olma'],['shot','Şut'],['save','Kurtarış'],['pass','Pas denemesi'],['corner','Korner'],['tackle','Top kapma'],['interception','Pas arası'],['foul','Faul'],['offside','Ofsayt'],['yellow_card','Sarı kart'],['red_card','Kırmızı kart']];
  const value=(o,k)=>o[k]===null?'–':o[k]+(k==='possession'?'%':'');
  const totals=el('matchTotals');
  if(!totals.firstElementChild)totals.innerHTML='<div class="xi-match-section-head"><h3>Maç istatistikleri</h3><span><i class="home"></i><i class="away"></i></span></div><div class="xi-stat-key"></div><details class="xi-stat-detail"><summary>Tüm istatistikler</summary><div class="xi-stat-table"></div></details>';
  const keys=['possession','shot','save','pass'];
  totals.querySelector('.xi-stat-key').innerHTML=rows.filter(([k])=>keys.includes(k)).map(([k,label])=>{
   const a=Number(home[k])||0,b=Number(away[k])||0,n=a+b,share=n?100*a/n:50;
   return '<div class="xi-stat-line"><div><b>'+value(home,k)+'</b><span>'+label+'</span><b>'+value(away,k)+'</b></div><div class="xi-stat-track'+(n?'':' empty')+'" aria-hidden="true"><i style="width:'+share+'%"></i><i style="width:'+(100-share)+'%"></i></div></div>';
  }).join('');
  totals.querySelector('.xi-stat-table').innerHTML='<table aria-label="Canlı takım istatistikleri"><thead><tr><th scope="col" title="'+arenaEsc(teams[0].name)+'">'+arenaEsc(teams[0].name)+'</th><th scope="col">İstatistik</th><th scope="col" title="'+arenaEsc(teams[1].name)+'">'+arenaEsc(teams[1].name)+'</th></tr></thead><tbody>'+rows.map(([k,label])=>'<tr><td>'+value(home,k)+'</td><th scope="row">'+label+'</th><td>'+value(away,k)+'</td></tr>').join('')+'</tbody></table>';
 }

 const subSelection={home:{out:null,in:null},away:{out:null,in:null}};
 function renderRosters(){
  const v=ledger.view(),min=t=>Math.max(1,Math.ceil(t/60))+'′',root=el('matchRosters');
  const positions={GK:'KL',LB:'SLB',RB:'SGB',LWB:'SLB',RWB:'SGB',CB:'STP',LCB:'STP',RCB:'STP',DM:'MDO',LDM:'MDO',RDM:'MDO',LCM:'MO',CM:'MO',RCM:'MO',COM:'OOS',LW:'SLK',RW:'SGK',LM:'SLO',RM:'SGO',ST:'SF',CF:'FV'};
  if(!root.children.length){
   root.innerHTML=['home','away'].map((side,i)=>'<section class="xi-roster-team" data-side="'+side+'"><h3>'+arenaEsc(teams[i].name)+'</h3>'+(quick?'<div class="xi-quick-coach"><small>TEKNİK DİREKTÖR</small><b>'+arenaEsc(coachName(i))+'</b></div>':'')+'<div class="xi-coach"><h4>Kenardan talimatlar</h4><div class="xi-coach-buttons">'+Object.entries(localBall.coachCommands).map(([key,c])=>'<button type="button" data-shout="'+key+'" data-side="'+side+'" title="'+arenaEsc(c.hint)+'" aria-pressed="false">'+arenaEsc(c.label)+'</button>').join('')+'</div><small data-coach-state role="status" aria-live="polite"></small></div><div class="xi-match-tactical"><button type="button" data-tactic-open="'+side+'">Taktikleri düzenle</button><small data-tactic-state role="status" aria-live="polite"></small></div><div class="xi-sub-control"><h4>Değişiklik</h4><small class="xi-sub-status" title="Değişiklik için sahadaki oyuncuyu seç"></small><div class="xi-sub-pending"></div><div class="xi-sub-actions" hidden><button type="button" data-sub-confirm="'+side+'">Değişikliği iste</button><button type="button" data-sub-cancel="'+side+'">İptal</button></div></div><div class="xi-roster-data"></div>'+(quick?'<div class="xi-quick-performer"></div><div class="xi-quick-goals"></div>':'')+'</section>').join('');
   root.querySelectorAll('[data-shout]').forEach(b=>b.onclick=()=>{playback.shout(b.dataset.side,b.dataset.shout);renderCoach()});
   root.querySelectorAll('[data-tactic-open]').forEach(b=>b.onclick=()=>openMatchTactics(b.dataset.tacticOpen,b));
   root.onclick=e=>{
    const b=e.target.closest('[data-sub-choice],[data-sub-confirm],[data-sub-cancel]');
    if(!b||b.disabled||now.period==='ended'||skip)return;
    const side=b.dataset.side||b.dataset.subConfirm||b.dataset.subCancel,sel=subSelection[side];
    if(b.dataset.subChoice==='out'){const n=+b.dataset.number;sel.out=sel.out===n?null:n;sel.in=null}
    else if(b.dataset.subChoice==='in')sel.in=+b.dataset.number;
    else if(b.dataset.subCancel){sel.out=sel.in=null}
    else if(b.dataset.subConfirm&&sel.out!==null&&sel.in!==null){
     if(playback.substitute(side,sel.out,sel.in))sel.out=sel.in=null;
    }
    renderRosters();
   };
  }
  const focus=document.activeElement?.dataset.subChoice?{...document.activeElement.dataset}:null;
  for(const side of ['home','away']){
   const panel=root.querySelector('.xi-roster-team[data-side="'+side+'"]'),sel=subSelection[side],status=playback.subStatus(side),ended=now.period==='ended'||skip;
   const all=v[side].starters.concat(v[side].bench);
   if(sel.out!==null&&!playback.subOptions(side,sel.out).length)sel.out=sel.in=null;
   const eligible=sel.out===null?[]:playback.subOptions(side,sel.out);
   if(sel.in!==null&&!eligible.some(p=>p.number===sel.in))sel.in=null;
   const entry=p=>{
    const state=p.red_card?'Kırmızı kart':p.left!==null?'Çıktı '+min(p.left):!p.started&&p.entered!==null?'Girdi '+min(p.entered):p.active?'Sahada':'Yedek';
    const mark=p.rating===null?'':p.rating>=7.5?'good':p.rating<6?'poor':'normal';
    const detail=[p.goals?'G '+p.goals:'',p.assists?'A '+p.assists:'',p.yellow_card?'SK '+p.yellow_card:''].filter(Boolean).join(' · ');
    const choose=!ended&&p.active&&playback.subOptions(side,p.number).length?'out':!ended&&eligible.some(q=>q.number===p.number)?'in':'';
    const chosen=(choose==='out'&&sel.out===p.number)||(choose==='in'&&sel.in===p.number);
    const name=choose?'<button type="button" class="xi-player-pick" data-sub-choice="'+choose+'" data-side="'+side+'" data-number="'+p.number+'" aria-pressed="'+chosen+'" title="'+arenaEsc((choose==='out'?'Çıkan: ':'Giren: ')+p.name)+'">'+arenaEsc(p.name)+'</button>':'<span title="'+arenaEsc(p.name)+'">'+arenaEsc(p.name)+'</span>';
    const queued=status.pending.some(q=>q.outNumber===p.number||q.inNumber===p.number);
    return '<tr class="'+(p.active?'on-pitch':'off-pitch')+(chosen?' sub-selected':'')+(queued?' sub-queued':'')+'"><td>'+p.number+'</td><th scope="row">'+name+(detail?'<small>'+detail+'</small>':'')+'</th><td>'+arenaEsc(positions[p.role]||p.role||p.pos)+'</td><td title="'+arenaEsc(state)+'">'+(queued?'Bekliyor':p.left!==null?'↓ '+min(p.left):!p.started&&p.entered!==null?'↑ '+min(p.entered):p.red_card?'KK':p.active?(p.stamina==null?'–':Math.round(p.stamina)+'%'):'–')+'</td><td><b class="xi-rating '+mark+'">'+(p.rating===null?'–':p.rating.toFixed(1).replace('.',','))+'</b></td></tr>';
   };
   const list=(items,label)=>'<table aria-label="'+label+'"><thead><tr><th>No</th><th>Oyuncu</th><th>Mevki</th><th title="Kondisyon">Enerji</th><th title="Maç reytingi">Puan</th></tr></thead><tbody>'+items.map(entry).join('')+'</tbody></table>';
   const roster=panel.querySelector('.xi-roster-data'),starterLabel=quick?'İlk 5':'İlk 11';
   if(!roster.firstElementChild)roster.innerHTML='<div class="xi-starting"><h4>'+starterLabel+'</h4><div></div></div>'+(quick?'':'<details class="xi-match-bench"><summary>Yedekler <b>'+v[side].bench.length+'</b></summary><div></div></details>');
   roster.querySelector('.xi-starting>div').innerHTML=list(v[side].starters,starterLabel);
   if(!quick){const bench=roster.querySelector('.xi-match-bench');bench.querySelector('summary b').textContent=v[side].bench.length;bench.querySelector(':scope>div').innerHTML=list(v[side].bench,'Yedekler');if(sel.out!==null)bench.open=true;}
   if(quick){
    const best=all.filter(p=>p.rating!==null).sort((a,b)=>b.rating-a.rating||b.goals-a.goals||b.assists-a.assists||a.number-b.number)[0];
    const card=panel.querySelector('.xi-quick-performer');
    const detail=best?[['Gol',best.goals],['Asist',best.assists],['Tamamlanan pas',best.pass],['Top kapma',best.tackle],['Kurtarış',best.save]].filter(([,n])=>n>0).slice(0,3):[];
    const html='<small>ÖNE ÇIKAN OYUNCU</small>'+(best?'<div><strong>'+arenaEsc(best.name)+'</strong><b class="xi-rating '+(best.rating>=7.5?'good':best.rating<6?'poor':'normal')+'">'+best.rating.toFixed(1).replace('.',',')+'</b></div><p>'+(detail.length?detail.map(([k,n])=>n+' '+k).join(' · '):'Maç içi performans')+'</p>':'<p>Maç başladıktan sonra belirlenir.</p>');
    if(card.innerHTML!==html)card.innerHTML=html;
    const history=panel.querySelector('.xi-quick-goals'),goals=(remote?snapshot().goalHistory||[]:quickGoals).filter(g=>g.teamSide===side);
    const goalHtml='<h4>Goller · '+goals.length+'</h4>'+(goals.length?goals.map(g=>'<p><b>'+min(g.time)+'</b><span>'+arenaEsc(g.scorer||'Golcü bilinmiyor')+(g.assist?'<small>Asist: '+arenaEsc(g.assist)+'</small>':'')+'</span></p>').join(''):'<p class="hint">Henüz gol yok.</p>');
    if(history.innerHTML!==goalHtml)history.innerHTML=goalHtml;
   }
   const statusLine=panel.querySelector('.xi-sub-status'),out=all.find(p=>p.number===sel.out),incoming=all.find(p=>p.number===sel.in);
   const rights=status.remaining+' değişiklik · '+status.windows+' fırsat';
   const text=ended?'Maç tamamlandı':remote&&!own(side)?'Rakip takım':!status.remaining||!status.windows?'Değişiklik hakkı kalmadı':out?out.name+(incoming?' → '+incoming.name:' → Yedek seç'):rights;
   if(statusLine.textContent!==text)statusLine.textContent=text;
   const pendingHTML=status.pending.map(p=>'<small>Bekliyor: '+arenaEsc(p.outName)+' → '+arenaEsc(p.inName)+'</small>').join('');
   const pending=panel.querySelector('.xi-sub-pending');if(pending.innerHTML!==pendingHTML)pending.innerHTML=pendingHTML;
   panel.querySelector('.xi-sub-actions').hidden=ended||!out;
   panel.querySelector('[data-sub-confirm]').disabled=ended||!out||!incoming;
  }
  if(focus)root.querySelector('[data-sub-choice="'+focus.subChoice+'"][data-side="'+focus.side+'"][data-number="'+focus.number+'"]')?.focus({preventScroll:true});
  renderCoach();
  el('matchChanges').hidden=quick||!v.changes.length;
  if(!quick&&v.changes.length)el('matchChanges').innerHTML='<h4>Oyuncu değişiklikleri</h4>'+(v.changes.length?v.changes.map(c=>'<p><b>'+min(c.time)+'</b> · '+arenaEsc(teams[c.side==='away'?1:0].name)+' · <span class="in">↑ '+arenaEsc(c.incoming)+'</span> <span class="out">↓ '+arenaEsc(c.outgoing)+'</span> <small>'+(c.reason==='manual_manager_request'?'Manuel':'Otomatik')+'</small></p>').join(''):'<p class="hint">Henüz değişiklik yapılmadı.</p>');
 }

 const tacticFields=localBall.matchTacticGroups.flatMap(g=>g.fields);
 function tacticOption(field,value){
  if(typeof value==='number')return field.options.reduce((best,op)=>Math.abs(op[0]-value)<Math.abs(best[0]-value)?op:best);
  return field.options.find(op=>op[0]===value)||field.options[0];
 }
 function tacticDescription(patch){
  return tacticFields.filter(f=>Object.hasOwn(patch,f.key)).map(f=>f.label+': '+tacticOption(f,patch[f.key])[1]).join(' · ');
 }
 function openMatchTactics(side,trigger){
  if(now.period==='ended'||skip||el('liveTactics')||!own(side))return;
  const state=playback.tacticStatus(side),initial={...state.current,...state.pending},draft={...initial};
  const wasRunning=!remote&&!stop;if(wasRunning)el('localPause').click();
  const groups=localBall.matchTacticGroups.map(g=>'<fieldset><legend>'+g.title+'</legend>'+g.fields.map(f=>
   '<div class="xi-tactic-row"><span id="live-label-'+f.key+'">'+f.label+'</span><div role="group" aria-labelledby="live-label-'+f.key+'" aria-describedby="live-tradeoff-'+f.key+'">'+f.options.map((op,i)=>'<button type="button" data-live-key="'+f.key+'" data-live-option="'+i+'" aria-pressed="'+(op[0]===tacticOption(f,draft[f.key])[0])+'">'+op[1]+'</button>').join('')+'</div>'+tacticTradeoffMarkup(f.key,tacticOption(f,draft[f.key])[0],'live')+'</div>').join('')+'</fieldset>').join('');
  arena.insertAdjacentHTML('beforeend','<dialog id="liveTactics" class="xi-tactic-dialog" data-side="'+side+'" aria-labelledby="liveTacticsTitle"><header><div><small>MAÇ İÇİ TAKTİK</small><h3 id="liveTacticsTitle">'+arenaEsc(teams[side==='away'?1:0].name)+'</h3></div><button type="button" data-tactic-close aria-label="Kapat">×</button></header><div class="xi-tactic-body">'+groups+'</div><footer><small>Değişiklikler maç devam ettiğinde motora uygulanır.</small><div><button type="button" data-tactic-cancel>İptal</button><button type="button" data-tactic-apply>Uygula</button></div></footer></dialog>');
  const dialog=el('liveTactics');
  dialog.querySelectorAll('[data-live-key]').forEach(b=>b.onclick=()=>{
   const field=tacticFields.find(f=>f.key===b.dataset.liveKey);
   draft[field.key]=field.options[+b.dataset.liveOption][0];
   el('live-tradeoff-'+field.key).innerHTML=tacticTradeoffText(field.key,draft[field.key]);
   dialog.querySelectorAll('[data-live-key="'+field.key+'"]').forEach(q=>q.setAttribute('aria-pressed',String(q===b)));
  });
  dialog.querySelector('[data-tactic-apply]').onclick=()=>{
   const patch=Object.fromEntries(Object.entries(draft).filter(([key,v])=>v!==initial[key]));
   if(Object.keys(patch).length)playback.changeTactics(side,patch);
   dialog.close();
  };
  dialog.querySelector('[data-tactic-close]').onclick=dialog.querySelector('[data-tactic-cancel]').onclick=()=>dialog.close();
  dialog.onclose=()=>{dialog.remove();if(wasRunning&&stop&&now.period!=='ended'&&!skip)el('localPause').click();renderCoach();trigger.focus({preventScroll:true})};
  dialog.showModal();
 }
 function renderCoach(){
  const duration=s=>{const n=Math.max(0,Math.ceil(s));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};
  for(const side of ['home','away']){
   const panel=el('matchRosters').querySelector('.xi-roster-team[data-side="'+side+'"]');
   if(!panel)continue;
   const s=playback.coachStatus(side),ended=now.period==='ended'||skip;
   const tactics=playback.tacticStatus(side),tacticalStatus=panel.querySelector('[data-tactic-state]');
   const tacticText=ended?'Maç tamamlandı':tactics.pending?'Bekliyor · '+tacticDescription(tactics.pending):tacticDescription({style:tactics.current.style,press:tactics.current.press});
   if(tacticalStatus.textContent!==tacticText)tacticalStatus.textContent=tacticText;
   panel.querySelector('[data-tactic-open]').disabled=ended||!own(side);
   const key=s.pending||s.active,command=localBall.coachCommands[key];
   const text=ended?'Maç tamamlandı':s.pending?'Bekliyor · '+command.label+(stop?' (maçı sürdür)':''):s.active?command.label+' · '+duration(s.until-now.time):now.time<s.readyAt?'Yeni talimat: '+duration(s.readyAt-now.time):'Hazır · 90 sn etkili';
   const status=panel.querySelector('[data-coach-state]');
   if(status.textContent!==text)status.textContent=text;
   panel.querySelectorAll('[data-shout]').forEach(b=>{
    const disabled=ended||!own(side)||!!key||now.time<s.readyAt;
    if(b.disabled!==disabled)b.disabled=disabled;
    b.setAttribute('aria-pressed',String(b.dataset.shout===key));
   });
  }
 }
 let follow=true,dirty=false;
 {
  renderStats();renderRosters();
  log.onscroll=()=>{follow=log.scrollHeight-log.clientHeight-log.scrollTop<6;el('xiLive').hidden=follow};
  el('xiLive').onclick=()=>{follow=true;log.scrollTop=log.scrollHeight;el('xiLive').hidden=true;log.focus()};
 }
 function note(msg,type,eventTime=now.time){
  const line=document.createElement('p');line.textContent=Math.floor(eventTime/60)+':'+String(Math.floor(eventTime%60)).padStart(2,'0')+' · '+msg;
  line.className=['goal','shot','save','red_card','yellow_card','foul','corner','penalty','substitution'].includes(type)?'peak':type==='pass'?'pass':type==='manager_shout'||type==='manager_end'||type==='manager_tactics'?'coach-line':'';
  log.append(line);dirty=true;
 }
 function showGoal(goal,record=true,animate=true){
  if(quick&&!remote)quickGoals.push(goal);
  const team=teams[goal.teamSide==='away'?1:0].name;
  const scorer=goal.scorer||'Golcü bilinmiyor';
  const assistance=goal.assist?'Asist: '+goal.assist:'';
  const minute=Math.max(1,Math.ceil(goal.time/60))+'′';
  const score=goal.score.home+' : '+goal.score.away;
  const summary=el('lastGoal');summary.hidden=false;summary.dataset.side=goal.teamSide;
  summary.textContent=minute+' · '+team+' · '+scorer+(assistance?' · '+assistance:'')+' · '+score;
  if(record)note('GOL! '+scorer+' · '+team+(assistance?' · '+assistance:''),'goal');
  if(skip||!animate)return;
  const banner=el('goalBanner'),field=banner.parentElement;
  clearTimeout(goalTimer);
  banner.dataset.side=goal.teamSide;field.dataset.side=goal.teamSide;
  banner.querySelector('.xi-goal-kicker').textContent='GOL! · '+minute+' · '+team;
  banner.querySelector('.xi-goal-scorer').textContent=scorer;
  const assist=banner.querySelector('.xi-goal-assist');assist.textContent=assistance;assist.hidden=!assistance;
  banner.querySelector('.xi-goal-score').textContent=score;
  banner.hidden=false;field.classList.add('celebrating');
  goalHoldUntil=performance.now()+2500;carry=0;
  goalTimer=setTimeout(()=>{banner.hidden=true;field.classList.remove('celebrating')},4000);
 }
 function draw(t){
  ctx.fillStyle='#0b3f31';ctx.fillRect(0,0,840,544);ctx.fillStyle='#155940';ctx.fillRect(20,20,800,504);ctx.fillStyle='#ffffff07';for(let i=0;i<12;i+=2)ctx.fillRect(20+i*800/12,20,800/12,504);ctx.lineWidth=1.6;ctx.strokeStyle='#acd3b49c';ctx.strokeRect(20,20,800,504);ctx.beginPath();ctx.moveTo(420,20);ctx.lineTo(420,524);ctx.stroke();
  ctx.beginPath();ctx.arc(420,272,800*r.clearance/r.length,0,Math.PI*2);ctx.stroke();dot(420,272,2,'#acd3b4');
  for(const i of [1,-1]){ctx.strokeRect(i===1?20:820,272-r.boxWidth*252/r.width,i*r.boxDepth*800/r.length,r.boxWidth*504/r.width);ctx.strokeRect(i===1?20:820,272-r.goalWidth*252/r.width,-i*14,r.goalWidth*504/r.width)}
  ctx.textAlign='center';ctx.font='bold 12px sans-serif';
  function place(p,q,ball){
   const a=x(q)+(x(p)-x(q))*t,b=y(q)+(y(p)-y(q))*t;
   dot(a,b,ball?7:13,'#10231e');dot(a,b,ball?5:11,ball?'white':p.teamSide==='home'?'#ffd477':'#89ccff');
   if(!ball){ctx.fillStyle='#10231e';ctx.fillText(p.playerNumber,a,b+4);ctx.fillStyle='white';ctx.fillText(p.playerName.startsWith('Yedek ')?p.playerName.slice(6):p.playerName.split(' ').pop(),a,b-15)}
  }
  for(const p of now.players)place(p,prev.players.find(q=>q.id===p.id)||p);
  place(now.ball,prev.ball,true);
  const score=el('localScore'),result=now.score.home+' : '+now.score.away;
  if(score.querySelector('.xi-score-number').textContent!==result){score.querySelector('.xi-score-home').textContent=teams[0].name;score.querySelector('.xi-score-number').textContent=result;score.querySelector('.xi-score-away').textContent=teams[1].name;}
  el('localClock').textContent=(now.period==='ended'?'Maç sonu':remote?'Online':'Canlı')+' · '+clock();
 }
 function showQuickOutcome(shootout){
  const root=el('quickOutcome');if(!quick||!root)return;
  const winner=shootout?shootout.winner:now.score.home>now.score.away?0:1;
  const content='<div class="xi-quick-result"><b>'+arenaEsc(teams[winner].name)+' kazandı</b>'+(shootout?'<span>Penaltılar · '+shootout.score.join(' : ')+'</span>':'')+'</div>'+(shootout?'<div class="xi-penalty-grid">'+['home','away'].map((side,i)=>'<div><strong>'+arenaEsc(teams[i].name)+'</strong><span>'+shootout.kicks.filter(k=>k.side===side).map(k=>'<i class="'+(k.goal?'scored':'missed')+'" title="'+arenaEsc(k.name+(k.goal?' · Gol':' · Kaçtı'))+'">'+(k.goal?'●':'×')+'</i>').join('')+'</span></div>').join('')+'</div>':'');
  if(root.innerHTML!==content)root.innerHTML=content;root.hidden=false;
 }
 const labels={goal:'Gol',pass:'Pas',shot:'Şut',save:'Kurtarış',foul:'Faul',corner:'Korner',tackle:'Müdahale',interception:'Pas arası',kickoff:'Santra',offside:'Ofsayt',throw_in:'Taç',free_kick:'Serbest vuruş',penalty:'Penaltı',goal_kick:'Kale vuruşu',yellow_card:'Sarı kart',red_card:'Kırmızı kart'};
 function tick(time){
  if(!stop&&(skip||time>=goalHoldUntil))carry+=Math.min(.2,(time-lastTime)/1000);
  lastTime=time;
  for(let i=0;i<150&&(!stop||skip)&&now.period!=='ended';i++){
   const cost=!skip?.25/watchSpeed():.25;
   if(!skip&&(time<goalHoldUntil||carry<cost))break;
   prev=now;now=playback.step();carry=skip?0:carry-cost;
   const goals=goalTracker.record(now);
   {
    stats.record(prev,now);
    ledger.record(prev,now,goals);
    for(const event of now.events||[]){
     if(event.type==='substitution')note((event.outcome==='manual_manager_request'?'Manuel':'Otomatik')+' değişiklik · Giren '+(event.player?.info?.name||'')+' · Çıkan '+(event.secondaryPlayer?.info?.name||''),'substitution');
     else if(event.type==='sub_rejected')note(teams[event.teamSide==='away'?1:0].name+' · Değişiklik uygulanamadı (#'+event.outNumber+' → #'+event.inNumber+')','substitution');
     else if(event.type==='manager_tactics'){
      note('Taktik · '+teams[event.teamSide==='away'?1:0].name+' · '+tacticDescription(event.settings),event.type);renderCoach();
     }
     else if(['manager_shout','manager_end'].includes(event.type)){
      const team=teams[event.teamSide==='away'?1:0].name,c=localBall.coachCommands[event.outcome];
      note(event.type==='manager_shout'?'Teknik direktör · '+team+': '+c.label+'! · '+c.hint:team+' · '+c.label+' talimatı sona erdi.',event.type);
      renderCoach();
     }
    }
   }
   for(const goal of goals)showGoal(goal);
   for(const e of now.events||[])if(labels[e.type]&&e.type!=='goal')note(labels[e.type]+(e.restartStage==='awarded'?' kazanıldı · ':e.restartStage==='taken'?' kullanıldı · ':' ')+(now.players.find(p=>p.id===e.playerId)?.playerName||e.player?.info?.name||''),e.type);
   if(goals.length&&!skip)break;
  }
  {
   if(time-lastStatsTime>=250||now.period==='ended'){renderStats();renderRosters();lastStatsTime=time}
   const hint=now.period==='ended'?'Maç tamamlandı':!skip&&time<goalHoldUntil?'Gol sevinci · Maç birazdan devam edecek':el('localRate').value==='auto'?'Akıllı hız · '+String(watchSpeed()).replace('.',',')+'×':'Sabit hız · '+String(watchSpeed()).replace('.',',')+'×';
   if(el('watchHint').textContent!==hint)el('watchHint').textContent=hint;
  }
  if(dirty&&follow){log.scrollTop=log.scrollHeight;dirty=false}
  draw(skip||time<goalHoldUntil||now.period==='ended'?1:Math.min(1,Math.max(0,carry/(.25/watchSpeed()))));
  if(now.period!=='ended'){localFrame=requestAnimationFrame(tick);return}
  if(quick){
   const shootout=now.score.home===now.score.away?localBall.quickShootout(teams,game.seed):null;
   if(shootout)for(const k of shootout.kicks)note('Penaltı · '+k.name+(k.goal?' gol':' kurtarıldı'),'penalty');
   showQuickOutcome(shootout);
   if(follow)log.scrollTop=log.scrollHeight;
  }
  el('localPause').hidden=el('localRate').hidden=true;
 el('pick-localRate').hidden=true;
  el('localSkip').textContent='Yeni oyun';el('localSkip').onclick=()=>reset('intro');
 }
 if(remote){
  let seq=-1,lastGoalSeq=-1,lastFrameTime=-1,received=performance.now();
  el('localPause').onclick=()=>netAction('pause11',!snapshot().paused);
  el('localRate').onchange=()=>netAction('rate11',el('localRate').value);
  function syncRemote(time,force=false){
   if(!isTacticalOnline()||!snapshot()||!el('localPitch'))return;
   const s=snapshot();stop=s.paused||!tacticalConnected();
   if(s.frame.time!==lastFrameTime){prev=now;now=s.frame;lastFrameTime=now.time;received=time;}
   for(const e of s.log)if(e.seq>seq){note(e.text,e.type,e.time);seq=e.seq;}
   if(s.lastGoal?.seq>lastGoalSeq){lastGoalSeq=s.lastGoal.seq;showGoal(s.lastGoal,false,s.goalHold);}
   if(force||time-lastStatsTime>=250||now.period==='ended'){
    renderStats();renderRosters();lastStatsTime=time;
    el('localPause').disabled=!host();el('localPause').textContent=s.paused?'Devam':'Duraklat';
    el('localRate').disabled=!host();el('pick-localRate').disabled=!host();
    el('localRate').value=s.rate;el('pick-localRate').textContent=el('localRate').selectedOptions[0].text+' ▾';
    el('watchHint').textContent=now.period==='ended'?'Maç tamamlandı':!tacticalConnected()?'Bağlantı bekleniyor':s.paused?'Oda sahibi maçı duraklattı':s.goalHold?'Gol sevinci':(s.rate==='auto'?'Akıllı hız · ':'Sabit hız · ')+String(s.effectiveRate).replace('.',',')+'×';
   }
   if(dirty&&follow){log.scrollTop=log.scrollHeight;dirty=false}
   draw(stop||now.period==='ended'?1:Math.min(1,(time-received)/100));
   if(now.period==='ended'){if(quick)showQuickOutcome(s.shootout);el('localPause').hidden=el('pick-localRate').hidden=true;el('localSkip').hidden=false;el('localSkip').textContent='Arena menüsü';el('localSkip').onclick=()=>reset('intro');return;}
  }
  function remoteTick(time){syncRemote(time);if(isTacticalOnline()&&snapshot()?.frame.period!=='ended'&&el('localPitch'))localFrame=requestAnimationFrame(remoteTick)}
  remoteWatchSync=syncRemote;syncRemote(performance.now(),true);localFrame=requestAnimationFrame(remoteTick);return;
 }
 el('localPause').onclick=function(){stop=!stop;this.textContent=stop?'Devam':'Duraklat';renderCoach()};
 el('localSkip').onclick=()=>{skip=true;clearTimeout(goalTimer);el('goalBanner').hidden=true;el('goalBanner').parentElement.classList.remove('celebrating');renderCoach()};
 localFrame=requestAnimationFrame(tick);
}
