import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createService} from '../server.mjs';

const [viewportWidth,viewportHeight]=(process.env.DRAFT_VIEWPORT||'1920x1080').split('x').map(Number);
const temp=realpathSync(tmpdir());
const profile=mkdtempSync(join(temp,'masaport-ui-'));
const chrome=spawn(process.env.PE_CHROMIUM||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
 ['--headless=new','--disable-gpu','--disable-extensions','--no-first-run','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],
 {windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
const service=createService();
let partial='',id=0;
const pending=new Map(),errors=[];
chrome.stdio[4].setEncoding('utf8');
chrome.stdio[4].on('data',part=>{
 partial+=part;let i;
 while((i=partial.indexOf('\0'))!==-1){
  const message=JSON.parse(partial.slice(0,i));partial=partial.slice(i+1);
  if(message.id&&pending.has(message.id)){
   const [resolve,reject]=pending.get(message.id);pending.delete(message.id);
   if(message.error)reject(Error(message.error.message));else resolve(message.result);
  }
  if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description||message.params.exceptionDetails.text);
 }
});
function cdp(method,params={},sessionId){
 return new Promise((resolve,reject)=>{
  const mid=++id;const timeout=setTimeout(()=>{pending.delete(mid);reject(Error('Timeout '+method));},8000);
  pending.set(mid,[x=>{clearTimeout(timeout);resolve(x)},x=>{clearTimeout(timeout);reject(x)}]);
  chrome.stdio[3].write(JSON.stringify({id:mid,method,params,sessionId})+'\0');
 });
}
try{
 service.listen(0,'127.0.0.1');await once(service,'listening');
 const url='http://127.0.0.1:'+service.address().port;
 const {targetId}=await cdp('Target.createTarget',{url:'about:blank'});
 const {sessionId}=await cdp('Target.attachToTarget',{targetId,flatten:true});
 const send=(m,p)=>cdp(m,p,sessionId);
 await send('Runtime.enable');
 const evaluate=async expression=>{
  const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
  return r.result.value;
 };
 async function wait(q){for(let n=0;n<55;n++){if(await evaluate(q))return;await new Promise(r=>setTimeout(r,100));}throw Error('Not ready: '+q);}
 const has=s=>'Boolean(document.querySelector('+JSON.stringify(s)+'))';
 const js=s=>'document.querySelector('+JSON.stringify(s)+')';
 const click=s=>evaluate(js(s)+'.click()');
 const select=(s,v)=>evaluate(js(s)+'.value='+JSON.stringify(v));

 async function page(path,ready){await send('Page.navigate',{url:url+path});await wait('location.href==='+JSON.stringify(url+path)+' && '+has(ready));}

 await send('Emulation.setDeviceMetricsOverride',{width:viewportWidth,height:viewportHeight,deviceScaleFactor:1,mobile:false});
 const entry=()=>page('/Auction-Arena.html','#football');
 await entry();await click('#football');await click('#format1');await wait(has('#marketBudgetInput'));await click('[data-market-budget="1200"]');await click('#advance');await wait(has('#draftSearch'));
 assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth"));
 assert.equal(await evaluate("document.querySelectorAll('.xi-draft-team').length"),2);
 assert.ok(await evaluate("(()=>{const m=document.querySelector('.xi-draft-main'),teams=[...document.querySelectorAll('.xi-draft-team')];if(!m||teams.some(t=>m.contains(t)))return false;const [l,r]=teams.map(t=>t.getBoundingClientRect()),c=m.getBoundingClientRect();return l.right<c.left&&r.left>c.right&&Math.abs(l.top-c.top)<5&&Math.abs(r.top-c.top)<5})()"),'teams should flank the central draft window');
 assert.equal(await evaluate("getComputedStyle(document.querySelector('#arena')).backgroundColor"),'rgba(0, 0, 0, 0)');

 assert.equal(await evaluate("document.querySelectorAll('.xi-mini-slot').length"),22);
 assert.ok((await evaluate("[...document.querySelectorAll('.xi-list th')].map(e=>e.textContent)")).includes('Reyting'));
 assert.equal(await evaluate("document.querySelectorAll('.xi-list tbody tr[data-draft-lookup]').length"),364);
 assert.ok(await evaluate("document.querySelector('#draftExactPos').hidden&&document.querySelector('#draftExactRole').hidden"));
 await click('#pick-draftExactPos');assert.ok(await evaluate("document.querySelector('#menu-draftExactPos').matches(':popover-open')&&document.querySelector('#menu-draftExactPos').getAttribute('role')==='listbox'"));
 const shownPositions=await evaluate("[...document.querySelectorAll('#menu-draftExactPos [data-option-value]')].map(e=>e.dataset.optionValue)");
 assert.deepEqual(shownPositions,['','GK','LB','RB','LWB','RWB','CB','DM','CM','COM','LM','RM','LW','RW','CF','ST']);
 await click('#menu-draftExactPos [data-option-value="ST"]');assert.equal(await evaluate("document.querySelector('#draftExactPos').value"),'ST');
 await click('#pick-draftExactPos');await click('#menu-draftExactPos [data-option-value=""]');assert.equal(await evaluate("document.querySelectorAll('tr[data-draft-lookup]').length"),364);
 for(const pos of shownPositions.filter(Boolean)){
  await evaluate(`(()=>{const s=document.querySelector('#draftExactPos');s.value=${JSON.stringify(pos)};s.dispatchEvent(new Event('change'))})()`);
  assert.ok(await evaluate("document.querySelectorAll('tr[data-draft-lookup]').length>0"),pos+' must have players');
 }
 await evaluate("(()=>{const s=document.querySelector('#draftExactPos');s.value='';s.dispatchEvent(new Event('change'))})()");

 if(process.env.DRAFT_SCREENSHOT){const image=await send('Page.captureScreenshot',{format:'png'});writeFileSync(process.env.DRAFT_SCREENSHOT,Buffer.from(image.data,'base64'));}
 console.log('Draft layout metrics',await evaluate("Object.fromEntries(['main','#arena','.xi-draft-main','.xi-steps','.xi-draft-header','.xi-draft-headline','.xi-draft-tools','.xi-draft-filter-top','.xi-draft-filters','.xi-draft-listbar','.xi-list'].map(k=>{const e=document.querySelector(k),r=e.getBoundingClientRect();return [k,[Math.round(r.top),Math.round(r.height)]]}))"));
 const layout=await evaluate("(()=>{const list=document.querySelector('.xi-list').getBoundingClientRect(),search=document.querySelector('#draftSearch').getBoundingClientRect(),position=document.querySelector('#pick-draftExactPos').getBoundingClientRect(),role=document.querySelector('#pick-draftExactRole').getBoundingClientRect(),row=document.querySelector('tr[data-draft-lookup]').getBoundingClientRect();return {top:list.top,height:list.height,visibleRows:Math.floor((list.height-36)/row.height),filtersAligned:Math.abs(search.top-position.top)<3&&Math.abs(role.top-position.top)<3,quickSorts:document.querySelectorAll('.xi-draft-sort button[data-draft-sort]').length,orderCollapsed:document.querySelector('.xi-order-module')?.open===false,helpCollapsed:document.querySelector('.xi-rating-help')?.open===false}})()");
 assert.ok(layout.quickSorts===2&&layout.orderCollapsed&&layout.helpCollapsed,JSON.stringify(layout));
 if(viewportWidth>=1366)assert.ok(layout.filtersAligned&&layout.top<=380*(viewportHeight/1080)+25&&layout.visibleRows>=Math.floor(viewportHeight/90),JSON.stringify(layout));
 await click('.xi-order-module summary');assert.equal(await evaluate("document.querySelector('.xi-order-module').open"),true);assert.equal(await evaluate("document.querySelectorAll('.xi-draft-order span').length"),6);await click('.xi-order-module summary');
 await click('.xi-rating-help summary');assert.match(await evaluate("document.querySelector('#playerInfo').textContent"),/rol performansını/);await click('.xi-rating-help summary');
 await click('.xi-draft-sort summary');await click('.xi-draft-sort [data-draft-sort="value"]');assert.match(await evaluate("document.querySelector('.xi-draft-sort summary').textContent"),/Fiyat\/performans/);
 const vp=await evaluate("[...document.querySelectorAll('tr[data-draft-lookup]')].map(r=>+r.querySelector('[data-context-rating]').dataset.contextRating/+r.querySelector('[data-market-value]').dataset.marketValue)");
 assert.ok(vp.every((v,i)=>!i||v<=vp[i-1]));
 await click('.xi-draft-sort summary');await click('.xi-draft-sort [data-draft-sort="pool"]');assert.match(await evaluate("document.querySelector('.xi-draft-sort summary').textContent"),/Havuz sırası/);
 const orderIds=()=>evaluate("[...document.querySelectorAll('.xi-list tr[data-draft-lookup] [data-pick]')].map(e=>+e.dataset.pick)");
 const header=key=>'.xi-list th [data-draft-sort="'+key+'"]';
 const activeOrder=key=>evaluate(js(header(key))+".closest('th').getAttribute('aria-sort')");
 await click('[data-compare]');
 for(const key of ['name','country','rating','market','compare','select']){
  await click(header(key));const direction=await activeOrder(key),first=await orderIds();
  assert.equal(first.length,364);assert.ok(['ascending','descending'].includes(direction),key);
  assert.ok(await evaluate("document.activeElement?.classList.contains('xi-column-sort')"));
  const values=await evaluate(`[...document.querySelectorAll('tr[data-draft-lookup]')].map(r=>${{name:'r.querySelector(".xi-fit-inspect span").textContent',country:'r.cells[1].textContent',rating:'+r.querySelector("[data-context-rating]").dataset.contextRating',market:'+r.querySelector("[data-market-value]").dataset.marketValue',compare:'Number(r.querySelector("[data-compare]").getAttribute("aria-pressed")==="true")',select:'Number(!r.querySelector("[data-pick]").disabled)'}[key]})`);
  for(let i=1;i<values.length;i++){const a=values[i-1],b=values[i],cmp=typeof a==='number'?a-b:a.localeCompare(b,'tr');assert.ok(direction==='ascending'?cmp<=0:cmp>=0,key+' '+direction);}
  await click(header(key));assert.equal(await activeOrder(key),direction==='ascending'?'descending':'ascending');
  assert.deepEqual(await orderIds(),[...first].reverse(),key+' reversed list');
 }
 await click('[data-clear-compare]');
 console.log('All six draft headers sort and reverse actual rows, with keyboard focus and indicators.');
 const favoriteScroll=await evaluate(`(()=>{const list=document.querySelector('.xi-list');list.scrollTop=920;const top=list.getBoundingClientRect().top;const target=[...list.querySelectorAll('[data-fav]')].find(b=>{const r=b.getBoundingClientRect();return r.top>top+100&&r.bottom<top+300});target.focus({preventScroll:true});const scroll=list.scrollTop,id=target.dataset.fav;target.click();return {id,scroll,after:document.querySelector('.xi-list').scrollTop,marked:document.querySelector('[data-fav="'+id+'"]').getAttribute('aria-pressed'),focused:document.activeElement?.dataset.fav}})()`);
 assert.ok(favoriteScroll.scroll>100);assert.equal(favoriteScroll.after,favoriteScroll.scroll,'favoriting must not reset the scrolled list');assert.equal(favoriteScroll.marked,'true');assert.equal(favoriteScroll.focused,favoriteScroll.id);
 await click('[data-fav="'+favoriteScroll.id+'"]');
 assert.equal(await evaluate("document.querySelector('.xi-list').scrollTop"),favoriteScroll.scroll,'removing a favorite must preserve scroll');

 if(process.env.DRAFT_SCREENSHOT){const image=await send('Page.captureScreenshot',{format:'png'});writeFileSync(process.env.DRAFT_SCREENSHOT,Buffer.from(image.data,'base64'));}
 await evaluate("(()=>{const s=document.querySelector('#draftExactPos');s.value='ST';s.dispatchEvent(new Event('change'))})()");
 assert.ok(await evaluate("document.querySelectorAll('tr[data-draft-lookup]').length < 364"));
 await evaluate("(()=>{const s=document.querySelector('#draftExactRole');s.value='poacher';s.dispatchEvent(new Event('change'))})()");
 assert.ok(await evaluate("document.querySelectorAll('tr[data-draft-lookup]').length>0"));
 assert.ok(await evaluate("[...document.querySelectorAll('tr[data-draft-lookup]')].every(r=>r.querySelector('[data-context-rating]'))"));
 await click('[data-fav]');await click('#draftFavorites');assert.equal(await evaluate("document.querySelectorAll('tr[data-draft-lookup]').length"),1);
 await click('[data-fav]');assert.equal(await evaluate("document.querySelectorAll('tr[data-draft-lookup]').length"),0);assert.equal(await evaluate("document.querySelector('#draftFavorites b').textContent"),'0');

 await click('#draftFavorites');await click('[data-compare]');await evaluate("[...document.querySelectorAll('[data-compare]')][1].click()");assert.equal(await evaluate("document.querySelectorAll('.xi-compare-grid article').length"),2);
 await click('[data-clear-compare]');await click('.xi-list .inspect');await wait(has('#playerProfile'));assert.equal(await evaluate("document.querySelector('.xi-profile-ovr small').textContent"),'REYTING');assert.ok(await evaluate("document.querySelector('[data-profile-panel=overview]').hidden===false&&document.querySelector('[data-profile-panel=attributes]').hidden"));
 if(process.env.PROFILE_SCREENSHOT){const shot=await send('Page.captureScreenshot',{format:'png'});writeFileSync(process.env.PROFILE_SCREENSHOT,Buffer.from(shot.data,'base64'));}
 await click('[data-profile-jump=roles]');assert.equal(await evaluate("document.querySelector('[data-profile-panel=roles]').hidden"),false);
 await click('[data-profile-tab=attributes]');assert.equal(await evaluate("document.querySelectorAll('[data-attribute]').length"),46);assert.ok(await evaluate("document.querySelector('[data-profile-panel=attributes]').hidden===false"));
 await click('[data-profile-tab=overview]');await click('[data-profile-dismiss]');
 await click('[data-pos="FV"]');await click('[data-draft-sort="market"]');
 for(let i=0;i<36;i++){
  if(!await evaluate(has('[data-pick]:enabled'))){await click('[data-pos="KL"]');if(!await evaluate(has('[data-pick]:enabled')))await click('[data-pos=""]')}
  const picked=await evaluate("document.querySelector('[data-pick]:enabled').dataset.pick");
  await click('[data-pick]:enabled');
  if(i<35){assert.equal(await evaluate("document.querySelector('[data-last-draft-player]').dataset.lastDraftPlayer"),picked);if(i===0){const before=await evaluate("document.querySelector('.xi-draft-main header').getBoundingClientRect().height");await click('.xi-draft-history summary');assert.equal(await evaluate("document.querySelectorAll('[data-history-pick]').length"),1);const after=await evaluate("document.querySelector('.xi-draft-main header').getBoundingClientRect().height");assert.equal(after,before,'opening history should not expand the header')}}
  if(i<35&&await evaluate(has('[data-pos="FV"]')))await click('[data-pos="FV"]');
 }
 await wait(has('#localReady0'));assert.equal(await evaluate("document.querySelectorAll('[data-slot]').length"),18);
 assert.equal(await evaluate("document.querySelectorAll('.xi-tactics-grid .xi-jersey svg').length"),11);
 const slotLayout=await evaluate(`[...document.querySelectorAll('.xi-tactics-grid .slot,.xi-bench-module .slot')].map(e=>{const r=e.getBoundingClientRect(),shirt=e.querySelector('.xi-jersey'),icon=shirt.querySelector('svg').getBoundingClientRect(),name=e.querySelector('b').getBoundingClientRect(),role=e.querySelector('small').getBoundingClientRect();return {slot:e.dataset.slot,pseudo:getComputedStyle(shirt,'::before').content,iconBottom:icon.bottom,nameTop:name.top,nameBottom:name.bottom,roleTop:role.top,roleBottom:role.bottom,top:r.top,bottom:r.bottom,iconTop:icon.top}})`);
 assert.ok(slotLayout.every(v=>['none','normal'].includes(v.pseudo)&&v.iconBottom<=v.nameTop+0.5&&v.nameBottom<=v.roleTop+0.5&&v.iconTop>=v.top&&v.roleBottom<=v.bottom+0.5),JSON.stringify(slotLayout));

 assert.ok(await evaluate("document.querySelector('.xi-lineup-module')&&document.querySelector('.xi-role-module')&&document.querySelector('.xi-tactical-module')"));
 const slotCells="([...document.querySelector('.xi-tactics-grid').children].filter(e=>e.matches('[data-slot]')).map(e=>[e.dataset.slot,[...e.parentElement.children].indexOf(e)-1]))";
 const beforeCells=await evaluate(slotCells);await click('[data-slot="1"]');await click('[data-slot="2"]');assert.deepEqual(await evaluate(slotCells),beforeCells);
 const targetCell=await evaluate("document.querySelector('.xi-grid-empty').dataset.cell");
 await evaluate("(()=>{const a=document.querySelector('[data-slot=\"1\"]'),b=document.querySelector('[data-cell=\""+targetCell+"\"]'),dt=new DataTransfer();a.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));b.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}))})()");
 assert.notDeepEqual(await evaluate(slotCells),beforeCells);
 // Inspect all pre-match choices through the real dropdown, including boolean
 // transition options, then restore each initial setting.
 for(let tab=0;tab<3;tab++){
  await click('[data-group="'+tab+'"]');
  const fields=await evaluate("[...document.querySelectorAll('[data-setting]')].map(e=>({key:e.dataset.setting,current:e.value,values:[...e.options].map(o=>o.value)}))");
  for(const field of fields){
   const selector='[data-setting="'+field.key+'"]',desc='#xi-tradeoff-'+field.key,seen=[];
   for(const value of field.values){
    await evaluate("(()=>{const e=document.querySelector("+JSON.stringify(selector)+");e.value="+JSON.stringify(value)+";e.dispatchEvent(new Event('change'))})()");
    const pair=await evaluate("[...document.querySelectorAll("+JSON.stringify(desc+' span')+")].map(e=>e.textContent)");
    assert.equal(pair.length,2,field.key);assert.match(pair[0],/Avantaj/);assert.match(pair[1],/Dezavantaj/);seen.push(pair.join('|'));
   }
   assert.equal(new Set(seen).size,field.values.length,field.key);
   await evaluate("(()=>{const e=document.querySelector("+JSON.stringify(selector)+");e.value="+JSON.stringify(field.current)+";e.dispatchEvent(new Event('change'))})()");
  }
 }
 await click('[data-group="0"]');
 await evaluate("(()=>{const e=document.querySelector('[data-setting=tempo]');e.value='80';e.dispatchEvent(new Event('change'))})()");
 assert.match(await evaluate(js('#xi-tradeoff-tempo [data-tactic-risk]')+'.textContent'),/Top kaybı/);
 if(process.env.TACTIC_SCREENSHOT){const shot=await send('Page.captureScreenshot',{format:'png'});writeFileSync(process.env.TACTIC_SCREENSHOT,Buffer.from(shot.data,'base64'));}
 await click('#localReady0');await wait(has('#localReady1'));await click('#localReady1');await wait(has('#localPitch'));
  assert.ok(await evaluate("document.querySelector('.xi-match-modern')!==null && document.querySelectorAll('.xi-stat-key .xi-stat-line').length===4 && document.querySelectorAll('#matchTotals tbody tr').length===11"));
  assert.ok(await evaluate("document.querySelector('.xi-pitch-frame').getBoundingClientRect().width>document.querySelector('.xi-roster-team').getBoundingClientRect().width*2"));
  await click('.xi-match-bench summary');await click('.xi-stat-detail summary');
  assert.ok(await evaluate("document.querySelector('.xi-match-bench').open && document.querySelector('.xi-stat-detail').open"));
  await new Promise(r=>setTimeout(r,900));
  assert.ok(await evaluate("document.querySelector('.xi-match-bench').open && document.querySelector('.xi-stat-detail').open"));
  await click('.xi-match-bench summary');await click('.xi-stat-detail summary');
  if(process.env.MATCH_SCREENSHOT){const shot=await send('Page.captureScreenshot',{format:'png'});writeFileSync(process.env.MATCH_SCREENSHOT,Buffer.from(shot.data,'base64'));}

 await wait(has('[data-tactic-open="home"]:enabled'));await click('[data-tactic-open="home"]');await wait(has('#liveTactics[open]'));
 assert.equal(await evaluate("document.querySelectorAll('#liveTactics [data-tradeoff]').length"),12);
 await click('[data-live-key="tempo"][data-live-option="0"]');const lowTip=await evaluate(js('#live-tradeoff-tempo')+'.textContent');
 await click('[data-live-key="tempo"][data-live-option="2"]');const highTip=await evaluate(js('#live-tradeoff-tempo')+'.textContent');
 assert.notEqual(lowTip,highTip);assert.match(highTip,/Top kaybı/);await click('[data-tactic-cancel]');await wait('!'+has('#liveTactics'));
 console.log('All 35 tactical options update tradeoffs, including live tactics.');
 console.log('Desktop local: 364 cards, position/role, favorite, comparison, single rating, 36 free picks, 18-slot tactics and match verified.');
 await entry();await click('#football');await click('#pathCreate');await click('#format1');await wait(has('#marketBudgetInput'));await click('[data-market-budget="1200"]');await click('#netCreate');await wait(has('.room-code'));
 const code=await evaluate("document.querySelector('.room-code').textContent");
 const {browserContextId}=await cdp('Target.createBrowserContext');
 try{
 const {targetId:guest}=await cdp('Target.createTarget',{url:'about:blank',browserContextId});
 const {sessionId:guestSession}=await cdp('Target.attachToTarget',{targetId:guest,flatten:true});
 const guestSend=(m,p)=>cdp(m,p,guestSession);
 await guestSend('Runtime.enable');
 await guestSend('Emulation.setDeviceMetricsOverride',{width:viewportWidth,height:viewportHeight,deviceScaleFactor:1,mobile:false});
 const gEval=async expression=>{const r=await guestSend('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 async function gWait(q){for(let n=0;n<100;n++){if(await gEval(q))return;await new Promise(r=>setTimeout(r,80))}throw Error('guest timeout '+q)}
 const gClick=s=>gEval(js(s)+'.click()');
 await guestSend('Page.navigate',{url:url+'/Auction-Arena.html'});await gWait(has('#football'));await gClick('#football');await gClick('#netOpenJoin');await gWait(has('#arenaJoinCode'));
 await gEval("(()=>{const e=document.querySelector('#arenaJoinCode');e.value="+JSON.stringify(code)+";e.dispatchEvent(new Event('input',{bubbles:true}))})()");
 await gClick('#netJoin');await gWait(has('.room-code'));await wait("document.querySelector('#netStart')?.disabled===false");
 await click('#netStart');await wait(has('#draftSearch'));await gWait(has('#draftSearch'));
 await click(header('market'));await gClick(header('country'));
 const hostOrder=await activeOrder('market'),guestOrder=await gEval(js(header('country'))+".closest('th').getAttribute('aria-sort')");
 assert.equal(hostOrder,'ascending');assert.equal(guestOrder,'ascending');
 await click('[data-pos="FV"]');await gClick('[data-pos="FV"]');
 for(let i=0;i<36;i++){
  const host=[0,1,1,0][i%4]===0,ev=host?evaluate:gEval,cl=host?click:gClick,w=host?wait:gWait;
  await w("document.querySelector('.xi-draft-order .current small')?.textContent==='#"+(i+1)+"'");
  if(!await ev(has('[data-pick]:enabled'))){await cl('[data-pos="KL"]');if(!await ev(has('[data-pick]:enabled')))await cl('[data-pos=""]')}
  const picked=await ev("document.querySelector('[data-pick]:enabled').dataset.pick");
  await cl('[data-pick]:enabled');
  if(i<35){const next="#"+(i+2),q="document.querySelector('.xi-draft-order .current small')?.textContent==="+JSON.stringify(next);await wait(q);await gWait(q);assert.equal(await evaluate("document.querySelector('[data-last-draft-player]').dataset.lastDraftPlayer"),picked);assert.equal(await gEval("document.querySelector('[data-last-draft-player]').dataset.lastDraftPlayer"),picked);if(i===0){assert.equal(await activeOrder('market'),hostOrder);assert.equal(await gEval(js(header('country'))+".closest('th').getAttribute('aria-sort')"),guestOrder);}}
 }
 await wait(has('#localReady0'));await gWait(has('#localReady1'));
 await gEval("(()=>{const e=document.querySelector('[data-setting=tempo]');e.value='80';e.dispatchEvent(new Event('change'))})()");
 assert.match(await gEval(js('#xi-tradeoff-tempo [data-tactic-risk]')+'.textContent'),/Top kaybı/);
 assert.notEqual(await evaluate(js('#xi-tradeoff-tempo')+'.textContent'),await gEval(js('#xi-tradeoff-tempo')+'.textContent'));
 await click('#localReady0');await gClick('#localReady1');await wait(has('#localPitch'));await gWait(has('#localPitch'));
 console.log('Two independent Chrome contexts: shared 36-pick draft and match transition verified.');
 }finally{await cdp('Target.disposeBrowserContext',{browserContextId});}
 assert.deepEqual(errors,[]);
}finally{
 await service.shutdown();
 const exited=once(chrome,'exit');chrome.kill();await Promise.race([exited,new Promise(r=>setTimeout(r,1200))]);
 if(dirname(realpathSync(profile))===temp&&basename(profile).startsWith('masaport-ui-'))rmSync(profile,{recursive:true,force:true,maxRetries:2,retryDelay:150});
}
