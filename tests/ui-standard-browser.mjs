import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createService} from '../server.mjs';

const temp=realpathSync(tmpdir());
const profile=mkdtempSync(join(temp,'masaport-ui-'));
const chrome=spawn(process.env.PE_CHROMIUM||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
 ['--headless=new','--autoplay-policy=no-user-gesture-required','--disable-gpu','--disable-extensions','--no-first-run','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],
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
 let hostIcon;
 async function page(path,ready){await send('Page.navigate',{url:url+path});await wait('location.href==='+JSON.stringify(url+path)+' && '+has(ready));}
 async function navbar(label,width){
  const result=await evaluate('(()=>{const bar=document.querySelector(".mp-navbar");const box=bar.querySelector(".mp-navbar-center").getBoundingClientRect();const frame=bar.getBoundingClientRect();const brand=bar.querySelector(".mp-nav-home");return [bar.querySelector("strong").textContent,Math.abs((box.left+box.right)/2-(frame.left+frame.right)/2),brand.getBoundingClientRect().width,document.documentElement.scrollWidth,document.querySelector("link[rel=icon]").href]})()');
  assert.equal(result[0],label);assert.ok(result[1]<3,JSON.stringify(result.slice(0,4)));assert.ok(result[2]>=44,JSON.stringify(result.slice(0,4)));assert.ok(result[3]<=width,JSON.stringify(result.slice(0,4)));
  hostIcon??=result[4];assert.equal(result[4],hostIcon);assert.match(hostIcon,/data:image\/svg\+xml,/);
 }
 for(const [width,height] of [[1920,1080],[1440,900],[1366,768],[390,900]]){
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  await page('/','.mp-hub');await navbar('Oyun Merkezi',width);
  assert.equal(await evaluate('document.querySelector(".mp-navbar .mp-nav-guest")?.textContent.trim()'),"Misafir");
  assert.equal(await evaluate(has('.mp-hub main > .mp-bar')),false);
  assert.equal(await evaluate(has('.mp-hub-shortcuts, .mp-hub [data-action=online], .mp-hub [data-action=join]')),false);
  await click('.mp-nav-settings');await wait(has('dialog[open]'));
  assert.equal(await evaluate('document.querySelectorAll("dialog fieldset").length'),3);
  const boxes=await evaluate('(()=>[innerHeight,...[".mp-settings-dialog",".mp-preferences",".mp-settings-body",".mp-settings-footer"].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),c=getComputedStyle(e);return [r.top,r.bottom,e.scrollHeight,c.height,c.maxHeight,c.gridTemplateRows,c.overflow]})])()');
  assert.ok(boxes[4][0]>=0&&boxes[4][1]<=boxes[0],JSON.stringify(boxes));
  const old=await evaluate(js('#pref-speed')+'.value');
  await select('#pref-speed',old==='reduced'?'system':'reduced');
  await click('.mp-settings-footer [data-close-preferences]');await wait('!'+has('dialog.mp-settings-dialog'));
  await click('.mp-nav-settings');assert.equal(await evaluate(js('#pref-speed')+'.value'),old);
  await select('#pref-speed','reduced');await click('.mp-settings-footer button[type=submit]');await wait('!'+has('dialog.mp-settings-dialog'));
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("property-empire.local.preferences.v1")).motion'),'reduced');
  await click('.mp-feature [data-action=local]');await wait(has('#setup'));await navbar('Property Empire',width);
  await click('[data-pawn-seat="0"]');await wait(has('.pawn-picker[open]'));assert.equal(await evaluate("document.querySelectorAll('[data-pawn-option]').length"),8);assert.ok(await evaluate("[...document.querySelectorAll('.pawn-picker .pawn-render')].every(e=>e.getAttribute('href').startsWith('data:image/webp')||e.getAttribute('href').startsWith('data:image/png'))"));
  if(width===1920&&process.env.PE_PAWN_PICKER){const shot=await send('Page.captureScreenshot',{format:'png'});writeFileSync(process.env.PE_PAWN_PICKER,Buffer.from(shot.data,'base64'));}
  await click('[data-pawn-option=car]');await wait('!'+has('.pawn-picker'));await click('[data-pawn-seat="1"]');await wait(has('.pawn-picker[open]'));await click('[data-pawn-option=rocket]');await wait('!'+has('.pawn-picker'));
  await click('#setup button[type=submit]');await wait(has('.mp-game-controls'));await navbar('Property Empire',width);assert.equal(await evaluate("document.querySelector('[data-pawn=\"0\"]').dataset.pawnModel"),'car');assert.equal(await evaluate("document.querySelector('[data-pawn=\"1\"]').dataset.pawnModel"),'rocket');
  if(width===1920&&process.env.PE_PAWN_BOARD){const shot=await send('Page.captureScreenshot',{format:'png'});writeFileSync(process.env.PE_PAWN_BOARD,Buffer.from(shot.data,'base64'));}
  const rollCentered="(()=>{const b=document.querySelector('.roll-action'),t=document.querySelector('.table-area'),p=document.querySelector('.board-scroll');if(!b||!b.closest('.table-caption')||document.querySelectorAll('.roll-action').length!==1)return false;const r=b.getBoundingClientRect(),s=t.getBoundingClientRect(),q=p.getBoundingClientRect();return Math.abs((r.left+r.right-s.left-s.right)/2)<3&&r.top>=q.bottom-2&&r.width>=180&&r.height>=44&&(innerWidth<901||r.bottom<=innerHeight-8)})()";
  assert.ok(await evaluate(rollCentered),'initial roll centred at board bottom '+width);
  const logo=await evaluate("(()=>{const t=document.querySelector('.board-logo .board-title'),r=t.getBBox(),d=document.querySelector('.iso-board foreignObject');return [r.x+r.width/2,r.y+r.height/2,+t.getAttribute('font-size'),d.getBoundingClientRect().top,t.getBoundingClientRect().bottom,document.querySelectorAll('.edition-landmark').length]})()");assert.ok(Math.abs(logo[0]-520)<2&&Math.abs(logo[1]-335)<10&&logo[2]===50&&logo[3]>logo[4]&&logo[5]===0,JSON.stringify(logo));

  if(width>=1366){
   const wheel=async dy=>{const p=await evaluate("(()=>{const r=document.querySelector('.board-scroll').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()");await send('Input.dispatchMouseEvent',{type:'mouseWheel',...p,deltaX:0,deltaY:dy});await new Promise(r=>setTimeout(r,140));};
   await wheel(-120);assert.equal(await evaluate(has('.board-scroll.zoomed')),false,'wheel must not zoom in');
   await click('[data-action=zoom]');await wait(has('.board-scroll.zoomed'));await wheel(120);assert.equal(await evaluate(has('.board-scroll.zoomed')),true,'wheel must not reset zoom');assert.ok(await evaluate(rollCentered));
   await click('[data-action=zoom]');await wait('!'+has('.board-scroll.zoomed'));await click('[data-action=camera-flat]');assert.equal(await evaluate("document.querySelectorAll('.flat-pawn small,.player-miniature small').length"),0);assert.equal(await evaluate("document.querySelector('.flat-pawn[data-pawn=\"0\"]').dataset.pawnModel"),'car');assert.ok(await evaluate("(()=>{const c=document.querySelector('.board .center').getBoundingClientRect(),t=document.querySelector('.board .board-title').getBoundingClientRect();return Math.abs((c.left+c.right-t.left-t.right)/2)<2&&Math.abs((c.top+c.bottom-t.top-t.bottom)/2)<2})()"));await wheel(-120);assert.equal(await evaluate(has('.board-scroll.zoomed')),false);await click('[data-action=camera-iso]');
  }
  for(let n=0;n<12&&(await evaluate(has('[data-action=startRoll]')));n++){const v=await evaluate("Number(document.querySelector('#app').dataset.version)");await click('[data-action=startRoll]');await wait("Number(document.querySelector('#app').dataset.version)>"+v);}
  await wait(has('[data-action=roll]'));assert.ok(await evaluate(rollCentered),'normal roll centred at board bottom '+width);
  if(width===1920&&process.env.PE_BOARD_SCREENSHOT){const shot=await send('Page.captureScreenshot',{format:'png'});writeFileSync(process.env.PE_BOARD_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  const v=await evaluate("Number(document.querySelector('#app').dataset.version)");await click('[data-action=roll]');await wait("Number(document.querySelector('#app').dataset.version)>"+v);

  await click('.mp-nav-settings');await wait(has('dialog[open]'));await click('.mp-settings-close');
  await click('.mp-nav-home');await wait(has('.mp-confirm [autofocus]:focus'));await click('.mp-confirm [autofocus]');await wait('!'+has('.mp-confirm'));await wait(has('.mp-game-controls'));
  await click('.mp-nav-home');await click('.mp-confirm .primary');await wait(has('.mp-hub'));
  await click('.mp-feature [data-action=local]');await wait(has('#setup'));await click('.mp-switch [data-action=online]');await wait(has('#nickname'));
  await navbar('Property Empire',width);
  await select('#nickname','Deniz');await click('button[value=create]');await wait(has('#code'));
  await navbar('Property Empire',width);
  await click('.mp-nav-home');await click('.mp-confirm .primary');await wait(has('.mp-hub'));
  await page('/Auction-Arena.html','#football');await navbar('Auction Arena',width);
  assert.equal(await evaluate('document.querySelectorAll(".arena-edition-hero .arena-art-card").length'),3);
  await click('#football');await wait('document.querySelector("#mp-game-edition")?.textContent==="Futbol Edition"');await navbar('Auction Arena',width);
  assert.equal(await evaluate('document.querySelectorAll(".arena-setup .arena-choice").length'),7);
  assert.ok(await evaluate('document.querySelector(".arena-setup-summary #chosenTheme").textContent.length>0'));
  const layout=await evaluate('(()=>{const a=document.querySelector(".arena-setup-options").getBoundingClientRect(),b=document.querySelector(".arena-setup-summary").getBoundingClientRect(),c=document.querySelector("#advance").getBoundingClientRect();return [a.right,a.bottom,b.left,b.top,document.querySelector("#chosenTheme").getBoundingClientRect().bottom,c.top]})()');
  assert.ok(width>=1366?layout[2]>=layout[0]:layout[3]>=layout[1],JSON.stringify(layout));
  assert.ok(layout[5]>=layout[4],JSON.stringify(layout));

  await click('#theme-legend');await click('#modeSurprise');
  assert.equal(await evaluate('document.querySelector("#chosenTheme").textContent'),'Klasik');
  assert.equal(await evaluate('document.querySelector("#chosenMode").textContent'),'Sürpriz liste');
  await click('#netOpenJoin');await wait(has('#arenaJoinCode'));assert.equal(await evaluate(has('#arenaJoinTeam')),true);
  await click('#netJoin');assert.match(await evaluate(js('#arenaJoinError')+'.textContent'),/8 karakterli/);
  await click('#netBack');await wait(has('.arena-setup'));
  assert.equal(await evaluate(js('#modeSurprise')+'.checked'),true);
  assert.equal(await evaluate(js('#theme-legend')+'.checked'),true);
  await click('#arena-settings');await wait(has('dialog[open]'));
  assert.equal(await evaluate(js('select[name=motion]')+'.value'),'reduced');
  await select('select[name=text]','115');await click('.mp-settings-footer button[type=submit]');await wait('!'+has('dialog.mp-settings-dialog'));
  assert.equal(await evaluate('document.documentElement.style.fontSize'),'115%');await navbar('Auction Arena',width);
  await select('#arenaTeam0','  Çınar & Yıldız  ');
  await select('#arenaTeam1','Sahil FK');
  await evaluate('["arenaTeam0","arenaTeam1"].forEach(id=>document.getElementById(id).dispatchEvent(new Event("input",{bubbles:true})))');
  await click('#advance');await wait(has('#openOffer'));
  assert.deepEqual(await evaluate('[...document.querySelectorAll("#clubs h3")].map(e=>e.textContent)'),['Çınar & Yıldız','Sahil FK']);
  assert.equal(await evaluate('document.querySelector(".arena-bid-focus").getAttribute("aria-label")'),'Açılış teklifi');
  await click('#openOffer');await wait(has('#add4'));
  assert.equal(await evaluate('document.querySelector(".arena-bid-value strong").textContent'),'10');
  assert.match(await evaluate('document.querySelector(".arena-bid-leader").textContent'),/Çınar & Yıldız/);
  await click('#add4');
  assert.equal(await evaluate('document.querySelector(".arena-bid-value strong").textContent'),'14');
  assert.match(await evaluate('document.querySelector(".arena-bid-leader").textContent'),/Sahil FK/);
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
  assert.equal(await evaluate('document.querySelector("#market-label").textContent'),'Sürpriz liste · Açılmamış');
  await click('#reset');await click('.mp-confirm .primary');await wait(has('#football'));
  await click('#football');await click('#theme-europe');await click('#modeSurprise');
  await click('#pathCreate');assert.equal(await evaluate(has('#arenaTeam1')),false);await click('#netCreate');await wait(has('.room-code'));
  assert.match(await evaluate('document.querySelector(".arena-team-list").textContent'),/Çınar & Yıldız.*Rakip bekleniyor/);
  assert.match(await evaluate('document.querySelector(".room-code").textContent'),/^[A-F0-9]{8}$/);
  assert.match(await evaluate('document.querySelector(".room-settings").textContent'),/Avrupa.*Sürpriz liste/);
  const roomCode=await evaluate(js('.room-code')+'.textContent');
  const {browserContextId}=await cdp('Target.createBrowserContext');
  try{
   const {targetId:guest}=await cdp('Target.createTarget',{url:'about:blank',browserContextId});
   const {sessionId:guestSession}=await cdp('Target.attachToTarget',{targetId:guest,flatten:true});
   const gsend=(m,p)=>cdp(m,p,guestSession);
   const geval=async expression=>{
    const result=await gsend('Runtime.evaluate',{expression,returnByValue:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
    return result.result.value;
   };
   async function guestWait(q){for(let n=0;n<70;n++){if(await geval(q))return;await new Promise(r=>setTimeout(r,100));}throw Error('Guest not ready: '+q);}
   await gsend('Page.navigate',{url:url+'/Auction-Arena.html'});
   await guestWait(has('#football'));await geval(js('#football')+'.click()');await geval(js('#netOpenJoin')+'.click()');
   await geval(js('#arenaJoinCode')+'.value='+JSON.stringify(roomCode));
   await geval('(()=>{const e=document.querySelector("#arenaJoinTeam");e.value="Sahil FK";e.dispatchEvent(new Event("input",{bubbles:true}));})()');
   await geval(js('#netJoin')+'.click()');
   await guestWait(has('.room-code'));
   await wait('document.querySelector("#netStart")?.disabled===false');
   assert.equal(await geval(js('.room-code')+'.textContent'),roomCode);
   assert.match(await evaluate(js('.arena-team-list')+'.textContent'),/Çınar & Yıldız.*Sahil FK/);
   assert.match(await geval(js('.arena-team-list')+'.textContent'),/Çınar & Yıldız.*Sahil FK/);
   await click('#netStart');
   await guestWait(has('.arena-bid-focus'));await wait(has('.arena-bid-focus'));
  }finally{await cdp('Target.disposeBrowserContext',{browserContextId});}

  await click('#reset');await click('.mp-confirm .primary');await wait(has('#football'));
  await click('#masaPortHome');await wait(has('.mp-hub'));
  console.log(width+' px: hub, Property Empire setup/game, Arena storefront/setup, same-device start, online room and settings OK');
 }


 // Real animations: record airborne, contact, rebound and settled frames from the live action.
 await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await page('/','.mp-hub');await click('.mp-nav-settings');await wait(has('dialog[open]'));await select('#pref-speed','system');await click('.mp-settings-footer button[type=submit]');await wait('!'+has('dialog.mp-settings-dialog'));await click('.mp-feature [data-action=local]');await wait(has('#setup'));await click('#setup button[type=submit]');await wait(has('[data-action=startRoll]'));
 await evaluate("(()=>{window.diceTrace=[];window.diceTraceObserver=new MutationObserver(()=>{const e=document.querySelector('.dice-stage .dice-solid');if(e&&!document.querySelector('.dice-total'))window.diceTrace.push(Number(e.dataset.air));});window.diceTraceObserver.observe(document.querySelector('#app'),{childList:true,subtree:true});})()");
 const ver="Number(document.querySelector('#app').dataset.version)",turn="document.querySelector('.turn-player b').textContent.trim()",topFaces="[...document.querySelectorAll('.dice-solid')].map(e=>+e.dataset.topFace)";
 const openingFaces=actor=>evaluate("(()=>{const row=[...document.querySelectorAll('.mp-actions ol li')].find(e=>e.textContent.startsWith("+JSON.stringify(actor)+"+' · '));const m=row?.textContent.match(/([1-6]) \\+ ([1-6]) = (?:[2-9]|1[0-2])/);return m?[+m[1],+m[2]]:null})()");
 await evaluate("(()=>{const a=JSON.parse(document.getElementById('audio-data').textContent),native=HTMLMediaElement.prototype.play;window.diceAudioTrace=[];HTMLMediaElement.prototype.play=function(){const key=Object.keys(a).find(k=>a[k]===this.src),p=native.call(this);if(key?.startsWith('dice-roll-')){const rec={key,played:false,duration:0};window.diceAudioTrace.push(rec);p.then(()=>{rec.played=true;rec.duration=this.duration},()=>{});}return p}})()");
 const rollActor=await evaluate(turn),rollVersion=await evaluate(ver);await click('[data-action=startRoll]');await wait("document.querySelector('.dice-stage .dice-solid')!==null");
 if(process.env.PE_DICE_AIR){const shot=await send('Page.captureScreenshot',{format:'png'});writeFileSync(process.env.PE_DICE_AIR,Buffer.from(shot.data,'base64'));}
 await wait(ver+'>'+rollVersion);const trace=await evaluate('window.diceTrace');assert.ok(trace.length>15,JSON.stringify(trace));const hit=trace.findIndex(x=>x<3.5);assert.ok(hit>0&&trace.slice(hit+1).some(x=>x>8),'surface contact then rebound '+JSON.stringify(trace));assert.ok(trace.at(-1)<1.5);await evaluate('window.diceTraceObserver.disconnect()');
 await wait("window.diceAudioTrace.some(x=>x.key==='dice-roll-normal'&&x.played&&Math.abs(x.duration-1.16)<.02)");
 const expected=await openingFaces(rollActor);assert.ok(expected);assert.deepEqual(await evaluate(topFaces),expected);assert.ok(await evaluate("document.querySelector('.dice-total').getBoundingClientRect().bottom<=document.querySelector('.iso-board foreignObject').getBoundingClientRect().bottom&&document.querySelector('.dice-solid').getBoundingClientRect().top>document.querySelector('.board-title').getBoundingClientRect().bottom"));
 if(process.env.PE_DICE_REST){const shot=await send('Page.captureScreenshot',{format:'png'});writeFileSync(process.env.PE_DICE_REST,Buffer.from(shot.data,'base64'));}
 await click('[data-action=camera-flat]');assert.deepEqual(await evaluate(topFaces),expected);await click('[data-action=camera-iso]');
 await click('.mp-nav-settings');await wait(has('dialog[open]'));await select('#pref-speed','reduced');await click('.mp-settings-footer button[type=submit]');await wait('!'+has('dialog.mp-settings-dialog'));if(await evaluate(has('[data-action=startRoll]'))){const v=await evaluate(ver),actor=await evaluate(turn);await click('[data-action=startRoll]');await wait(ver+'>'+v);assert.deepEqual(await evaluate(topFaces),await openingFaces(actor));}
 for(let n=0;n<12&&(await evaluate(has('[data-action=startRoll]')));n++){const v=await evaluate(ver);await click('[data-action=startRoll]');await wait(ver+'>'+v);}
 await wait("window.diceAudioTrace.some(x=>x.key==='dice-roll-reduced'&&x.played&&x.duration<.2)");
 await wait(has('[data-action=roll]'));await click('.mp-nav-settings');await wait(has('dialog[open]'));await select('#pref-speed','system');await click('.mp-settings-footer button[type=submit]');await wait('!'+has('dialog.mp-settings-dialog'));
 assert.equal(await evaluate("document.querySelectorAll('[data-pawn] .pawn-model-art text,.player-miniature small').length"),0);
 const movingModel=await evaluate("(()=>{const n=Number(document.querySelector('.mp-players .player.current').dataset.playerId);return document.querySelector('[data-pawn=\"'+n+'\"]').dataset.pawnModel})()"),movingVersion=await evaluate(ver);await evaluate("(()=>{window.__pawnFrames=[];const sample=()=>{const g=document.querySelector('.moving-pawn');if(g)window.__pawnFrames.push({x:parseFloat(g.style.left),y:parseFloat(g.style.top),lift:Number(g.dataset.lift),shadow:Number(g.querySelector('.moving-pawn-shadow').style.opacity),tilt:g.querySelector('.pawn-preview').style.transform,view:g.dataset.camera});if(!window.__pawnTraceDone)requestAnimationFrame(sample)};requestAnimationFrame(sample)})()");await click('[data-action=roll]');await wait(has('.moving-pawn .pawn-preview'));assert.equal(await evaluate("document.querySelector('.moving-pawn').dataset.pawnModel"),movingModel);await wait(ver+'>'+movingVersion);
 await evaluate('window.__pawnTraceDone=true');const pawnFrames=await evaluate('window.__pawnFrames');assert.ok(pawnFrames.length>5,JSON.stringify(pawnFrames));assert.ok(pawnFrames.some(f=>f.lift>1&&f.shadow<.5));assert.ok(pawnFrames.some(f=>f.lift<.2&&f.shadow>.5));assert.ok(new Set(pawnFrames.map(f=>f.x+':'+f.y)).size>5);assert.ok(pawnFrames.every(f=>Number.isFinite(f.lift)&&f.lift>=0));assert.equal(await evaluate(has('.moving-pawn')),false);
 console.log('Property Empire animated dice: actual airborne/contact/rebound frames, authoritative settled faces, flat and reduced motion verified');

 // Verify the actual online dice action moves between authorized seats only.
 await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await page('/','.mp-hub');await click('.mp-feature [data-action=local]');await wait(has('#setup'));await click('.mp-switch [data-action=online]');await wait(has('#nickname'));await select('#nickname','Deniz');await click('button[value=create]');await wait(has('#invite'));const invite=await evaluate(js('#invite')+'.value');
 const {browserContextId:peContext}=await cdp('Target.createBrowserContext');try{
  const {targetId:guest}=await cdp('Target.createTarget',{url:'about:blank',browserContextId:peContext});const {sessionId:guestSession}=await cdp('Target.attachToTarget',{targetId:guest,flatten:true});const gs=(m,p)=>cdp(m,p,guestSession);await gs('Runtime.enable');await gs('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});await gs('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  const ge=async expression=>{const a=await gs('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(a.exceptionDetails)throw Error(a.exceptionDetails.text);return a.result.value};async function gw(q){for(let n=0;n<100;n++){if(await ge(q))return;await new Promise(r=>setTimeout(r,100))}throw Error('guest '+q)};const gc=s=>ge(js(s)+'.click()');
  await gs('Page.navigate',{url:invite});await gw(has('#nickname'));await ge(js('#nickname')+'.value="Sahil"');await gc('button[value=join]');await gw(has('[data-action=ready]'));await wait(has('[data-action=ready]'));await click('[data-action=lobby-pawn]');await wait(has('.pawn-picker[open]'));await click('[data-pawn-option=hat]');await wait('!'+has('.pawn-picker'));await gw("document.querySelector('.mp-seats').textContent.includes('Silindir şapka')");await gc('[data-action=lobby-pawn]');await gw(has('.pawn-picker[open]'));await gc('[data-pawn-option=boat]');await gw('!'+has('.pawn-picker'));await wait("document.querySelector('.mp-seats').textContent.includes('Yelkenli')");await click('[data-action=ready]');await gc('[data-action=ready]');await wait("document.querySelector('[data-action=start]')?.disabled===false");await click('[data-action=start]');await wait(has('#app[data-version]'));await gw(has('#app[data-version]'));const models="[...document.querySelectorAll('.iso-board [data-pawn]')].sort((a,b)=>+a.dataset.pawn-+b.dataset.pawn).map(e=>e.dataset.pawnModel)";assert.deepEqual(await evaluate(models),['hat','boat']);assert.deepEqual(await ge(models),['hat','boat']);
  const number="Number(document.querySelector('#app').dataset.version)";
  for(let n=0;n<12;n++){
   const h=await evaluate(has('[data-action=startRoll]')),g=await ge(has('[data-action=startRoll]'));if(!h&&!g)break;assert.notEqual(h,g);assert.ok(await (h?evaluate:ge)(has('.table-caption [data-action=startRoll]')));const v=await evaluate(number);await (h?click:gc)('[data-action=startRoll]');await wait(number+'>'+v);await gw(number+'>'+v);
  }
  const h=await evaluate(has('[data-action=roll]')),g=await ge(has('[data-action=roll]'));assert.notEqual(h,g);assert.ok(await (h?evaluate:ge)(has('.table-caption [data-action=roll]')));const v=await evaluate(number);await (h?click:gc)('[data-action=roll]');await wait(number+'>'+v);await gw(number+'>'+v);console.log('Property Empire online: authorized opening/normal dice action and synchronized state verified');
 }finally{await cdp('Target.disposeBrowserContext',{browserContextId:peContext});}
 // Deterministic board snapshot for the two online seats.
 await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 const hook=`window.testPortfolio=(player,withAssets)=>{state=createGame(['Deniz','Sahil'],'tr');seat=player;state.phase='manage';state.active=1;if(withAssets){state.assets[1].owner=0;state.assets[3].owner=1;}render();};`;
 const tradeHook=`window.testTrade=online=>{const initial=createGame(['Deniz','Sahil'],'tr',false);initial.phase='manage';initial.active=1;initial.assets[1].owner=0;const offered=dispatch(initial,{type:'offer',actor:0,trade:{to:1,give:[1],take:[],giveCash:10,takeCash:25}});game=localGame(offered);state=game.snapshot();readySeat=1;seat=online?1:undefined;disconnected=false;render();};window.tradeState=()=>[state.version,state.offers.length,state.assets[1].owner,...state.players.map(p=>p.cash)];window.replaceTradeState=()=>{state={...state,version:state.version+1,offers:[]};render()};`;
 const materialHook="window.testMaterial=()=>{state=createGame(['Deniz','Sahil'],'tr');state.phase='manage';seat=undefined;state.assets[1]={owner:0,level:3,mortgaged:false};state.assets[3]={owner:0,level:5,mortgaged:false};state.assets[21]={owner:1,level:5,mortgaged:false};state.assets[39]={owner:1,level:5,mortgaged:false};render();};";
 const landmarksHook="window.testLandmarks=(map,view)=>{state=createGame(['Deniz','Sahil'],map);state.phase='manage';seat=undefined;camera=view;for(const t of BOARD)if(t.kind==='property')state.assets[t.id]={owner:0,level:5,mortgaged:false};render();};";
 const paperHook="window.testPaper=()=>{const initial=createGame(['Deniz','Sahil'],'tr',false);initial.phase='buy';initial.active=0;initial.players[0].pos=8;game=localGame(initial);state=game.snapshot();seat=undefined;readySeat=0;disconnected=false;selected=8;render();};window.paperState=()=>[state.assets[8].owner,state.players[0].cash];";
 const fixtureHtml=readFileSync('MasaPort.html','utf8').replace('</script></body>',()=>hook+tradeHook+materialHook+landmarksHook+paperHook+'</script></body>');
 const fixtureServer=createServer((_,response)=>response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(fixtureHtml));
 fixtureServer.listen(0,'127.0.0.1');await once(fixtureServer,'listening');
 try{
 await send('Page.navigate',{url:'http://127.0.0.1:'+fixtureServer.address().port});
 await wait('typeof window.testPortfolio==="function"');
 await evaluate('testPaper()');await wait(has('.purchase-deed'));assert.ok(await evaluate("(()=>{const c=document.querySelector('.purchase-deed'),b=c.querySelector('[data-action=buy]'),r=b.getBoundingClientRect(),edge=getComputedStyle(c,'::after');return getComputedStyle(c).backgroundImage.includes('data:image/svg+xml')&&getComputedStyle(c.querySelector('.deed-band')).backgroundImage.includes('data:image/svg+xml')&&edge.backgroundImage.includes('data:image/svg+xml')&&edge.pointerEvents==='none'&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('[data-action=buy]')===b})()"));
 assert.match(await evaluate(js('.purchase-deed h3')+'.textContent'),/Kırklareli/);assert.deepEqual(await evaluate("[...document.querySelectorAll('.purchase-deed .deed-values strong')].map(e=>e.textContent)"),['120 k','12 k','1380 k']);
 if(process.env.PE_PAPER_SCREENSHOT){const r=await evaluate("(()=>{const r=document.querySelector('.purchase-deed').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1}})()");const shot=await send('Page.captureScreenshot',{format:'png',clip:r});writeFileSync(process.env.PE_PAPER_SCREENSHOT,Buffer.from(shot.data,'base64'));}
 await click('.purchase-deed [data-action=buy]');await wait('paperState()[0]===0');assert.deepEqual(await evaluate('paperState()'),[0,1380]);console.log('Property Empire: textured purchase card, exact price and working buy action');

 // The primary target remains at one coordinate through purchase, ending the
 // turn, rolling again and entering an actual auction. Card actions stay put.
 const dockPoint="(()=>{const b=document.querySelector('.turn-main-action'),t=document.querySelector('.table-area'),p=document.querySelector('.board-scroll');if(!b||!b.closest('.turn-dock-main'))return null;const r=b.getBoundingClientRect(),s=t.getBoundingClientRect(),q=p.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,width:r.width,height:r.height,center:Math.abs((r.left+r.right-s.left-s.right)/2),below:r.top>=q.bottom-2,bottom:r.bottom}})()";
 const turnEnd=await evaluate(dockPoint);assert.ok(turnEnd&&turnEnd.center<3&&turnEnd.below&&turnEnd.bottom<1080,JSON.stringify(turnEnd));
 function innerHeightForTest(){return 1080}
 assert.equal(await evaluate("document.querySelector('.turn-dock-main [data-action=end]')!==null&&document.querySelectorAll('[data-action=end]').length===1"),true);
 await click('.turn-dock-main [data-action=end]');await wait(has('.turn-dock-main [data-action=roll]'));
 const nextRoll=await evaluate(dockPoint);assert.ok(Math.abs(nextRoll.x-turnEnd.x)<3&&Math.abs(nextRoll.y-turnEnd.y)<3,JSON.stringify({turnEnd,nextRoll}));
 await evaluate('testPaper()');await wait(has('.purchase-deed [data-action=auction]'));
 assert.ok(await evaluate("document.querySelector('.purchase-deed [data-action=buy]')!==null&&document.querySelector('.turn-dock [data-action=buy]')===null"));
 await click('.purchase-deed [data-action=auction]');await wait(has('.turn-dock-main [data-action=bid]'));
 const bidPoint=await evaluate(dockPoint);assert.ok(Math.abs(bidPoint.x-turnEnd.x)<3&&Math.abs(bidPoint.y-turnEnd.y)<3,JSON.stringify({turnEnd,bidPoint}));
 assert.ok(await evaluate("document.querySelector('.turn-dock #bid')!==null&&document.querySelector('.turn-dock [data-action=pass]')!==null"));
 if(process.env.PE_DOCK_SCREENSHOT){const shot=await send('Page.captureScreenshot',{format:'png'});writeFileSync(process.env.PE_DOCK_SCREENSHOT,Buffer.from(shot.data,'base64'));}
 await click('.turn-dock [data-action=bid-preset][data-amount="5"]');assert.equal(await evaluate("document.querySelector('#bid').value"),'5');
 await click('.turn-dock-main [data-action=bid]');await wait(has('.turn-dock [data-action=pass]'));
 await click('.turn-dock [data-action=pass]');await wait(has('.turn-dock-main [data-action=end]'));
 assert.equal(await evaluate('paperState()[0]'),0);
 console.log('Property Empire: fixed turn action target, property-card exception and actual auction verified');
 await evaluate('testMaterial()');assert.equal(await evaluate("document.querySelectorAll('.iso-print').length"),40);assert.equal(await evaluate("document.querySelectorAll('.iso-board [data-model]').length"),0);assert.ok(await evaluate("document.querySelectorAll('.building-shadow').length>=3"));assert.ok(await evaluate("document.querySelectorAll('.surface-wear .surface-scratch').length>=20"));
 if(process.env.PE_MATERIAL_SCREENSHOT){const shot=await send('Page.captureScreenshot',{format:'png'});writeFileSync(process.env.PE_MATERIAL_SCREENSHOT,Buffer.from(shot.data,'base64'));}

 console.log('Portfolio: generic property buildings; replica assets omitted');
 await evaluate('testPortfolio(0,false)');
 assert.ok(await evaluate('document.querySelector(".my-properties")?.getClientRects().length>0'));
 assert.equal(await evaluate(has('.my-properties .property-front')),false);
 await evaluate('testPortfolio(0,true)');assert.ok(await evaluate("getComputedStyle(document.querySelector('.my-properties article')).backgroundImage.includes('data:image/svg+xml')&&getComputedStyle(document.querySelector('.my-properties article'),'::after').pointerEvents==='none'"));
 const owned=()=>evaluate('[...document.querySelectorAll(".my-properties .property-front")].map(b=>+b.dataset.id)');
 assert.deepEqual(await owned(),[1]);
 await click('.my-properties .property-front');
 assert.equal(await evaluate(js('.my-properties [data-action=request-mortgage]')+'.disabled'),true);
 await evaluate('testPortfolio(1,true)');
 assert.deepEqual(await owned(),[3]);
 await click('.my-properties .property-front');
 assert.equal(await evaluate(js('.my-properties [data-action=request-mortgage]')+'.disabled'),false);
 await click('.my-properties [data-action=request-mortgage]');
 assert.equal(await evaluate(js('.my-properties .mortgage-check')+'.hidden'),false);
 await click('.my-properties [data-action=cancel-mortgage]');
 assert.equal(await evaluate(js('.my-properties .mortgage-check')+'.hidden'),true);
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:false});
 assert.equal(await evaluate(js('.my-properties')+'.getClientRects().length'),0);
 console.log('Property Empire: online seat ownership, turn guards and mobile visibility OK');
 for(const online of [false,true]){
  await evaluate('testTrade('+online+')');
  const before=await evaluate('tradeState()');
  await click('.trade-inbox [data-action=accept]');
  await wait(has('.mp-confirm [autofocus]:focus'));
  assert.match(await evaluate(js('#mp-confirm-message')+'.textContent'),/Sahil/);
  const summary=await evaluate(js('.mp-trade-confirm-summary')+'.innerText');
  for(const expected of ['Veriyorsun','Alıyorsun','Deniz','Balıkesir','10 kredi','25 kredi'])assert.ok(summary.includes(expected),summary);
  const box=await evaluate('(()=>{const r=document.querySelector(".mp-confirm").getBoundingClientRect();return [r.left,r.right,innerWidth]})()');
  assert.ok(box[0]>=0&&box[1]<=box[2],JSON.stringify(box));
  await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await wait('!'+has('.mp-confirm'));
  assert.deepEqual(await evaluate('tradeState()'),before);
  assert.ok(await evaluate(has('.trade-inbox [data-action=accept]:focus')));
  await click('.trade-inbox [data-action=accept]');
  await evaluate('replaceTradeState()');
  await click('.mp-confirm .primary');
  await wait('!'+has('.mp-confirm'));
  assert.deepEqual(await evaluate('tradeState()'),[before[0]+1,0,...before.slice(2)]);
  await evaluate('testTrade('+online+')');
  await click('.trade-inbox [data-action=accept]');
  await evaluate('document.querySelector(".mp-confirm .primary").click()');
  await wait('tradeState()[1]===0');
  assert.deepEqual(await evaluate('tradeState()'),[before[0]+1,0,1,before[3]+15,before[4]-15]);
 }
 console.log('Property Empire: trade summary, Escape, stale offer and one transfer verified in both seat views');
 }finally{fixtureServer.closeAllConnections();await new Promise(resolve=>fixtureServer.close(resolve));}
 const staticHtml=readFileSync('Auction-Arena.html','utf8');
 const staticArena=createServer((_,response)=>response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(staticHtml));
 staticArena.listen(0,'127.0.0.1');await once(staticArena,'listening');
 try{
  const staticURL='http://127.0.0.1:'+staticArena.address().port;
  await send('Page.navigate',{url:staticURL});
  await wait('location.origin==='+JSON.stringify(staticURL)+' && '+has('#football'));
  await click('#football');await click('#theme-europe');await click('#pathCreate');await click('#netCreate');
  await wait('document.querySelector("#arenaSetupOnlineError")?.textContent.includes("Oda oluşturulamadı")===true');
  assert.equal(await evaluate(js('#theme-europe')+'.checked'),true);
  assert.equal(await evaluate(has('#arenaJoinCode')),false);
 }finally{staticArena.closeAllConnections();await new Promise(resolve=>staticArena.close(resolve));}
 const offlineURL=pathToFileURL(resolve('Auction-Arena.html')).href;
 await send('Page.navigate',{url:offlineURL});
 await wait('location.protocol==="file:" && '+has('#football'));
 await click('#football');
 assert.equal(await evaluate(js('#netCreate')+'.disabled'),true);
 assert.equal(await evaluate(js('#netOpenJoin')+'.disabled'),true);
 assert.equal(await evaluate(js('#advance')+'.disabled'),false);
 assert.match(await evaluate(js('#arena-offline-note')+'.textContent'),/npm start/);
 console.log('Static HTTP missing WebSocket and file:// explanations OK');
 assert.deepEqual(errors,[]);
} finally{
 await service.shutdown();
 const exited=once(chrome,'exit');
 await Promise.race([cdp('Browser.close').catch(()=>{}),exited,new Promise(r=>setTimeout(r,1200))]);
 if(chrome.exitCode===null){await Promise.race([exited,new Promise(r=>setTimeout(r,1200))]);if(chrome.exitCode===null)chrome.kill();}
 await Promise.race([exited,new Promise(r=>setTimeout(r,1200))]);
 if(dirname(realpathSync(profile))===temp&&basename(profile).startsWith('masaport-ui-'))rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:250});
}


